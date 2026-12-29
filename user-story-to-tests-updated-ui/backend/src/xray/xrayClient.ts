export class XrayError extends Error {
    constructor(message: string, public status: number) {
        super(message)
    }
}

export interface XrayTestCase {
    id: string
    title: string
    category: string
    steps: string[]
    testData?: string
    expectedResult: string
    precondition?: string
    priority?: string
}

export interface XrayCreateRequest {
    jiraProjectId: string
    jiraProjectKey: string
    jiraBaseUrl: string
    storyKey: string
    storyId?: string
    testCase: XrayTestCase
}

export interface XrayCreateResult {
    testCaseId: string
    success: boolean
    status: 'Created' | 'Failed' | 'Skipped' | 'Partial'
    issueId?: string
    issueKey?: string
    url?: string
    error?: string
}

export function isXrayEnabled(): boolean {
    return !!process.env.XRAY_BASE_URL?.trim()
        && !!process.env.XRAY_CLIENT_ID?.trim()
        && !!process.env.XRAY_CLIENT_SECRET?.trim()
}

interface GraphQlResponse<T> {
    data?: T
    errors?: Array<{ message?: string }>
}

export class XrayClient {
    private baseUrl: string
    private clientId: string
    private clientSecret: string
    private bearerToken?: string
    private bearerExpiresAt = 0

    constructor() {
        const base = process.env.XRAY_BASE_URL?.trim()
        const clientId = process.env.XRAY_CLIENT_ID?.trim()
        const clientSecret = process.env.XRAY_CLIENT_SECRET?.trim()
        if (!base || !clientId || !clientSecret) {
            throw new XrayError('XRAY_BASE_URL, XRAY_CLIENT_ID or XRAY_CLIENT_SECRET is not configured on the server', 503)
        }
        this.baseUrl = base.replace(/\/+$/, '')
        this.clientId = clientId
        this.clientSecret = clientSecret
    }

    private async authenticate(force = false): Promise<string> {
        if (!force && this.bearerToken && Date.now() < this.bearerExpiresAt) return this.bearerToken

        let res: Response
        try {
            res = await fetch(`${this.baseUrl}/api/v2/authenticate`, {
                method: 'POST',
                headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
                body: JSON.stringify({ client_id: this.clientId, client_secret: this.clientSecret }),
                signal: AbortSignal.timeout(30_000)
            })
        } catch (err) {
            throw new XrayError(`Could not reach Xray Cloud: ${(err as Error).message}`, 502)
        }

        const text = await res.text().catch(() => '')
        if (!res.ok) {
            throw new XrayError(this.httpDetail(text, `Xray authentication failed with HTTP ${res.status}`), res.status === 401 ? 401 : 502)
        }

        let token = text.trim().replace(/^"|"$/g, '')
        try {
            const json = JSON.parse(text)
            token = typeof json === 'string' ? json : (json.token || json.accessToken || '')
        } catch { /* plain bearer token is valid */ }
        if (!token) throw new XrayError('Xray authentication returned no Bearer token', 502)

        this.bearerToken = token
        this.bearerExpiresAt = Date.now() + (23 * 60 * 60 * 1000)
        return token
    }

    private httpDetail(text: string, fallback: string): string {
        if (!text) return fallback
        try {
            const json = JSON.parse(text)
            return json.error || json.message || json.error_description || JSON.stringify(json)
        } catch {
            return text.slice(0, 500)
        }
    }

    private async graphql<T>(query: string, variables: Record<string, unknown>, forceAuth = false): Promise<T> {
        const token = await this.authenticate(forceAuth)
        let res: Response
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
            })
        } catch (err) {
            throw new XrayError(`Could not reach Xray GraphQL: ${(err as Error).message}`, 502)
        }

        const text = await res.text().catch(() => '')
        if (!res.ok) {
            if (res.status === 401 && !forceAuth) {
                this.bearerToken = undefined
                this.bearerExpiresAt = 0
                return this.graphql(query, variables, true)
            }
            throw new XrayError(this.httpDetail(text, `Xray GraphQL HTTP error ${res.status}`), res.status)
        }

        let payload: GraphQlResponse<T>
        try {
            payload = JSON.parse(text)
        } catch {
            throw new XrayError('Xray returned an invalid GraphQL response', 502)
        }
        if (payload.errors?.length) {
            const message = payload.errors.map(error => error.message).filter(Boolean).join('; ')
            throw new XrayError(`Xray GraphQL error: ${message || 'Unknown GraphQL error'}`, 400)
        }
        if (!payload.data) throw new XrayError('Xray GraphQL response contained no data', 502)
        return payload.data
    }

    private marker(req: XrayCreateRequest): string {
        const safeStory = req.storyKey.replace(/[^A-Za-z0-9_-]/g, '-').slice(0, 45)
        const safeCase = req.testCase.id.replace(/[^A-Za-z0-9_-]/g, '-').slice(0, 30)
        return `tcms-${safeStory}-${safeCase}`
    }

    private async findExisting(req: XrayCreateRequest): Promise<{ issueId?: string; issueKey?: string } | undefined> {
        const marker = this.marker(req)
        const query = `query FindTest($jql: String!) {
            getTests(jql: $jql, limit: 10) {
                total
                results {
                    issueId
                    jira(fields: ["key"])
                }
            }
        }`
        try {
            const data = await this.graphql<any>(query, {
                jql: `labels = "${marker}" AND project = "${req.jiraProjectKey}"`
            })
            const test = data.getTests?.results?.[0]
            if (!test) return undefined
            const jira = test.jira || {}
            return { issueId: test.issueId ? String(test.issueId) : undefined, issueKey: jira.key }
        } catch (err) {
            // Duplicate detection is best-effort: a schema/query mismatch must not
            // prevent the create request from reaching Xray.
            return undefined
        }
    }

    private description(req: XrayCreateRequest): string {
        const test = req.testCase
        const sections = [
            `Category: ${test.category}`,
            `Test Case ID: ${test.id}`,
            test.precondition ? `Precondition: ${test.precondition}` : undefined,
            test.testData ? `Test Data: ${test.testData}` : undefined
        ].filter((value): value is string => !!value)
        return sections.join('\n')
    }

    private jiraUrl(jiraBaseUrl: string, issueKey: string): string {
        return `${jiraBaseUrl.replace(/\/+$/, '').replace(/\/browse\/[^/]+$/, '')}/browse/${encodeURIComponent(issueKey)}`
    }

    async create(req: XrayCreateRequest): Promise<XrayCreateResult> {
        const existing = await this.findExisting(req)
        if (existing?.issueKey) {
            return {
                testCaseId: req.testCase.id,
                success: true,
                status: 'Skipped',
                issueId: existing.issueId,
                issueKey: existing.issueKey,
                url: this.jiraUrl(req.jiraBaseUrl, existing.issueKey),
                error: 'Already exists in Xray'
            }
        }

        const marker = this.marker(req)
        const testIssueTypeId = process.env.XRAY_TEST_ISSUE_TYPE_ID?.trim()
        const testIssueTypeName = process.env.XRAY_TEST_ISSUE_TYPE?.trim() || 'Test'
        const jiraFields: Record<string, unknown> = {
            project: { key: req.jiraProjectKey },
            issuetype: testIssueTypeId ? { id: testIssueTypeId } : { name: testIssueTypeName },
            summary: req.testCase.title,
            description: this.description(req),
            labels: [marker, 'generated-by-tcms', `category-${req.testCase.category.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`]
        }
        if (req.testCase.priority?.trim()) {
            jiraFields.priority = { name: req.testCase.priority.trim() }
        }

        const createMutation = `mutation CreateTest($jira: JSON!, $testType: UpdateTestTypeInput!, $steps: [CreateStepInput!]!) {
            createTest(testType: $testType, steps: $steps, jira: $jira) {
                test {
                    issueId
                    jira(fields: ["id", "key"])
                }
                warnings
            }
        }`

        const steps = req.testCase.steps.map((action, index) => ({
            action,
            data: req.testCase.testData || '',
            result: index === req.testCase.steps.length - 1
                ? req.testCase.expectedResult
                : 'Step completed successfully'
        }))

        let createData: any
        try {
            createData = await this.graphql<any>(createMutation, {
                jira: { fields: jiraFields },
                testType: { name: 'Manual' },
                steps
            })
        } catch (err) {
            const message = err instanceof Error ? err.message : ''
            if (/test issue type is not configured/i.test(message)) {
                throw new XrayError(
                    `The Xray Test issue type "${testIssueTypeName}" is not available in Jira project ${req.jiraProjectKey} (ID ${req.jiraProjectId}). Add Xray Test issue type 'Test' to the project's issue type scheme, or set XRAY_TEST_ISSUE_TYPE / XRAY_TEST_ISSUE_TYPE_ID in .env.`,
                    400
                )
            }
            throw err
        }

        const created = createData.createTest?.test
        const issueId = created?.issueId ? String(created.issueId) : undefined
        const issueKey = created?.jira?.key
        if (!issueId && !issueKey) {
            throw new XrayError('Xray created no identifiable Test issue', 502)
        }

        if (!issueKey) {
            throw new XrayError('Xray returned issueId but no Jira issue key', 502)
        }

        return {
            testCaseId: req.testCase.id,
            success: true,
            status: 'Created',
            issueId,
            issueKey,
            url: this.jiraUrl(req.jiraBaseUrl, issueKey)
        }
    }
}
