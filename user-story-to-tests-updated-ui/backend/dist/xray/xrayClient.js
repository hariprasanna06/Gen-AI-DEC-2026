"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.XrayClient = exports.XrayError = void 0;
exports.isXrayEnabled = isXrayEnabled;
class XrayError extends Error {
    status;
    constructor(message, status) {
        super(message);
        this.status = status;
    }
}
exports.XrayError = XrayError;
function isXrayEnabled() {
    return !!process.env.XRAY_BASE_URL?.trim()
        && !!process.env.XRAY_CLIENT_ID?.trim()
        && !!process.env.XRAY_CLIENT_SECRET?.trim();
}
class XrayClient {
    baseUrl;
    clientId;
    clientSecret;
    bearerToken;
    bearerExpiresAt = 0;
    constructor() {
        const base = process.env.XRAY_BASE_URL?.trim();
        const clientId = process.env.XRAY_CLIENT_ID?.trim();
        const clientSecret = process.env.XRAY_CLIENT_SECRET?.trim();
        if (!base || !clientId || !clientSecret) {
            throw new XrayError('XRAY_BASE_URL, XRAY_CLIENT_ID or XRAY_CLIENT_SECRET is not configured on the server', 503);
        }
        this.baseUrl = base.replace(/\/+$/, '');
        this.clientId = clientId;
        this.clientSecret = clientSecret;
    }
    async authenticate(force = false) {
        if (!force && this.bearerToken && Date.now() < this.bearerExpiresAt)
            return this.bearerToken;
        let res;
        try {
            res = await fetch(`${this.baseUrl}/api/v2/authenticate`, {
                method: 'POST',
                headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
                body: JSON.stringify({ client_id: this.clientId, client_secret: this.clientSecret }),
                signal: AbortSignal.timeout(30_000)
            });
        }
        catch (err) {
            throw new XrayError(`Could not reach Xray Cloud: ${err.message}`, 502);
        }
        const text = await res.text().catch(() => '');
        if (!res.ok) {
            throw new XrayError(this.httpDetail(text, `Xray authentication failed with HTTP ${res.status}`), res.status === 401 ? 401 : 502);
        }
        let token = text.trim().replace(/^"|"$/g, '');
        try {
            const json = JSON.parse(text);
            token = typeof json === 'string' ? json : (json.token || json.accessToken || '');
        }
        catch { }
        if (!token)
            throw new XrayError('Xray authentication returned no Bearer token', 502);
        this.bearerToken = token;
        this.bearerExpiresAt = Date.now() + (23 * 60 * 60 * 1000);
        return token;
    }
    httpDetail(text, fallback) {
        if (!text)
            return fallback;
        try {
            const json = JSON.parse(text);
            return json.error || json.message || json.error_description || JSON.stringify(json);
        }
        catch {
            return text.slice(0, 500);
        }
    }
    async graphql(query, variables, forceAuth = false) {
        const token = await this.authenticate(forceAuth);
        let res;
        try {
            res = await fetch(`${this.baseUrl}/api/v2/graphql`, {
                method: 'POST',
                headers: {
                    Authorization: `Bearer ${token}`,
                    Accept: 'application/json',
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({ query, variables }),
                signal: AbortSignal.timeout(30_000)
            });
        }
        catch (err) {
            throw new XrayError(`Could not reach Xray GraphQL: ${err.message}`, 502);
        }
        const text = await res.text().catch(() => '');
        if (!res.ok) {
            if (res.status === 401 && !forceAuth) {
                this.bearerToken = undefined;
                this.bearerExpiresAt = 0;
                return this.graphql(query, variables, true);
            }
            throw new XrayError(this.httpDetail(text, `Xray GraphQL HTTP error ${res.status}`), res.status);
        }
        let payload;
        try {
            payload = JSON.parse(text);
        }
        catch {
            throw new XrayError('Xray returned an invalid GraphQL response', 502);
        }
        if (payload.errors?.length) {
            const message = payload.errors.map(error => error.message).filter(Boolean).join('; ');
            throw new XrayError(`Xray GraphQL error: ${message || 'Unknown GraphQL error'}`, 400);
        }
        if (!payload.data)
            throw new XrayError('Xray GraphQL response contained no data', 502);
        return payload.data;
    }
    marker(req) {
        const safeStory = req.storyKey.replace(/[^A-Za-z0-9_-]/g, '-').slice(0, 45);
        const safeCase = req.testCase.id.replace(/[^A-Za-z0-9_-]/g, '-').slice(0, 30);
        return `tcms-${safeStory}-${safeCase}`;
    }
    async findExisting(req) {
        const marker = this.marker(req);
        const query = `query FindTest($jql: String!) {
            getTests(jql: $jql, limit: 10) {
                total
                results {
                    issueId
                    jira(fields: ["key"])
                }
            }
        }`;
        try {
            const data = await this.graphql(query, {
                jql: `labels = "${marker}" AND project = "${req.jiraProjectKey}"`
            });
            const test = data.getTests?.results?.[0];
            if (!test)
                return undefined;
            const jira = test.jira || {};
            return { issueId: test.issueId ? String(test.issueId) : undefined, issueKey: jira.key };
        }
        catch (err) {
            return undefined;
        }
    }
    description(req) {
        const test = req.testCase;
        const sections = [
            `Category: ${test.category}`,
            `Test Case ID: ${test.id}`,
            test.precondition ? `Precondition: ${test.precondition}` : undefined,
            test.testData ? `Test Data: ${test.testData}` : undefined
        ].filter((value) => !!value);
        return sections.join('\n');
    }
    jiraUrl(jiraBaseUrl, issueKey) {
        return `${jiraBaseUrl.replace(/\/+$/, '').replace(/\/browse\/[^/]+$/, '')}/browse/${encodeURIComponent(issueKey)}`;
    }
    async create(req) {
        const existing = await this.findExisting(req);
        if (existing?.issueKey) {
            return {
                testCaseId: req.testCase.id,
                success: true,
                status: 'Skipped',
                issueId: existing.issueId,
                issueKey: existing.issueKey,
                url: this.jiraUrl(req.jiraBaseUrl, existing.issueKey),
                error: 'Already exists in Xray'
            };
        }
        const marker = this.marker(req);
        const testIssueTypeId = process.env.XRAY_TEST_ISSUE_TYPE_ID?.trim();
        const testIssueTypeName = process.env.XRAY_TEST_ISSUE_TYPE?.trim() || 'Test';
        const jiraFields = {
            project: { key: req.jiraProjectKey },
            issuetype: testIssueTypeId ? { id: testIssueTypeId } : { name: testIssueTypeName },
            summary: req.testCase.title,
            description: this.description(req),
            labels: [marker, 'generated-by-tcms', `category-${req.testCase.category.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`]
        };
        if (req.testCase.priority?.trim()) {
            jiraFields.priority = { name: req.testCase.priority.trim() };
        }
        const createMutation = `mutation CreateTest($jira: JSON!, $testType: UpdateTestTypeInput!) {
            createTest(testType: $testType, jira: $jira) {
                test {
                    issueId
                    jira(fields: ["id", "key"])
                }
                warnings
            }
        }`;
        let createData;
        try {
            createData = await this.graphql(createMutation, {
                jira: { fields: jiraFields },
                testType: { name: 'Manual' }
            });
        }
        catch (err) {
            const message = err instanceof Error ? err.message : '';
            if (/test issue type is not configured/i.test(message)) {
                throw new XrayError(`The Xray Test issue type "${testIssueTypeName}" is not available in Jira project ${req.jiraProjectKey} (ID ${req.jiraProjectId}). Add Xray Test issue type 'Test' to the project's issue type scheme, or set XRAY_TEST_ISSUE_TYPE / XRAY_TEST_ISSUE_TYPE_ID in .env.`, 400);
            }
            throw err;
        }
        const created = createData.createTest?.test;
        const issueId = created?.issueId ? String(created.issueId) : undefined;
        const issueKey = created?.jira?.key;
        if (!issueId && !issueKey) {
            throw new XrayError('Xray created no identifiable Test issue', 502);
        }
        const partialErrors = [];
        if (issueId) {
            const stepsMutation = `mutation UpdateTestSteps($issueId: String!, $steps: [StepInput!]!) {
                updateTestIssue(testIssueId: $issueId, steps: $steps) {
                    warnings
                }
            }`;
            const steps = req.testCase.steps.map((action, index) => ({
                action,
                data: req.testCase.testData || '',
                result: index === req.testCase.steps.length - 1
                    ? req.testCase.expectedResult
                    : 'Step completed successfully'
            }));
            try {
                await this.graphql(stepsMutation, { issueId, steps });
            }
            catch (err) {
                partialErrors.push(err instanceof Error ? err.message : 'Could not map Xray test steps');
            }
            const coverageMutation = `mutation AddTestToRequirement($testIssueId: String!, $requirementIssueId: String!) {
                addTestToRequirement(testIssueId: $testIssueId, requirementIssueId: $requirementIssueId) {
                    addedTestEnvironments
                    warnings
                }
            }`;
            try {
                await this.graphql(coverageMutation, {
                    testIssueId: issueId,
                    requirementIssueId: req.storyId || req.storyKey
                });
            }
            catch (err) {
                partialErrors.push(err instanceof Error ? err.message : 'Could not associate the Xray Test with the Jira story');
            }
        }
        if (!issueKey) {
            throw new XrayError('Xray returned issueId but no Jira issue key', 502);
        }
        if (partialErrors.length) {
            return {
                testCaseId: req.testCase.id,
                success: true,
                status: 'Partial',
                issueId,
                issueKey,
                url: this.jiraUrl(req.jiraBaseUrl, issueKey),
                error: partialErrors.join('; ')
            };
        }
        return {
            testCaseId: req.testCase.id,
            success: true,
            status: 'Created',
            issueId,
            issueKey,
            url: this.jiraUrl(req.jiraBaseUrl, issueKey)
        };
    }
}
exports.XrayClient = XrayClient;
//# sourceMappingURL=xrayClient.js.map