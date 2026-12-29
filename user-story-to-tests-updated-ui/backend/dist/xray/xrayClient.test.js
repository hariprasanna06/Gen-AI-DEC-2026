"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const node_test_1 = __importDefault(require("node:test"));
const strict_1 = __importDefault(require("node:assert/strict"));
const xrayClient_1 = require("./xrayClient");
const originalFetch = globalThis.fetch;
const originalEnv = {
    XRAY_BASE_URL: process.env.XRAY_BASE_URL,
    XRAY_CLIENT_ID: process.env.XRAY_CLIENT_ID,
    XRAY_CLIENT_SECRET: process.env.XRAY_CLIENT_SECRET
};
node_test_1.default.after(() => {
    globalThis.fetch = originalFetch;
    if (originalEnv.XRAY_BASE_URL === undefined)
        delete process.env.XRAY_BASE_URL;
    else
        process.env.XRAY_BASE_URL = originalEnv.XRAY_BASE_URL;
    if (originalEnv.XRAY_CLIENT_ID === undefined)
        delete process.env.XRAY_CLIENT_ID;
    else
        process.env.XRAY_CLIENT_ID = originalEnv.XRAY_CLIENT_ID;
    if (originalEnv.XRAY_CLIENT_SECRET === undefined)
        delete process.env.XRAY_CLIENT_SECRET;
    else
        process.env.XRAY_CLIENT_SECRET = originalEnv.XRAY_CLIENT_SECRET;
});
function configure() {
    process.env.XRAY_BASE_URL = 'https://xray.cloud.getxray.app';
    process.env.XRAY_CLIENT_ID = 'client-id';
    process.env.XRAY_CLIENT_SECRET = 'client-secret';
}
(0, node_test_1.default)('isXrayEnabled requires all credentials', () => {
    delete process.env.XRAY_BASE_URL;
    delete process.env.XRAY_CLIENT_ID;
    delete process.env.XRAY_CLIENT_SECRET;
    strict_1.default.equal((0, xrayClient_1.isXrayEnabled)(), false);
    configure();
    strict_1.default.equal((0, xrayClient_1.isXrayEnabled)(), true);
});
(0, node_test_1.default)('creates a Manual Test and returns actual Jira issue fields', async () => {
    configure();
    let calls = 0;
    globalThis.fetch = (async (_url, init) => {
        calls++;
        if (String(_url).endsWith('/authenticate')) {
            return new Response(JSON.stringify({ token: 'bearer-token' }), { status: 200, headers: { 'Content-Type': 'application/json' } });
        }
        const body = JSON.parse(String(init?.body || '{}'));
        if (body.query?.includes('FindTest')) {
            return new Response(JSON.stringify({ data: { getTests: { total: 0, results: [] } } }), { status: 200 });
        }
        if (body.query?.includes('CreateTest')) {
            strict_1.default.match(body.query, /UpdateTestTypeInput!/);
            strict_1.default.deepEqual(body.variables?.jira?.fields?.issuetype, { name: 'Test' });
            strict_1.default.equal(body.variables?.jira?.fields?.project?.key, 'HL');
            strict_1.default.equal(body.variables?.jira?.fields?.summary, 'Verify login with valid credentials');
            return new Response(JSON.stringify({ data: { createTest: { test: { issueId: '10421', jira: { key: 'HL-101' } }, warnings: [] } } }), { status: 200 });
        }
        return new Response(JSON.stringify({ data: { updateTestIssue: { warnings: [] } } }), { status: 200 });
    });
    const client = new xrayClient_1.XrayClient();
    const result = await client.create({
        jiraProjectId: '10000',
        jiraProjectKey: 'HL',
        jiraBaseUrl: 'https://company.atlassian.net',
        storyKey: 'HL-100',
        storyId: '10001',
        testCase: {
            id: 'TC001',
            title: 'Verify login with valid credentials',
            category: 'Functional',
            precondition: 'Active user account exists',
            testData: 'Valid username and password',
            steps: ['Enter valid credentials', 'Click Login'],
            expectedResult: 'User lands on the dashboard'
        }
    });
    strict_1.default.equal(result.status, 'Created');
    strict_1.default.equal(result.issueId, '10421');
    strict_1.default.equal(result.issueKey, 'HL-101');
    strict_1.default.equal(result.url, 'https://company.atlassian.net/browse/HL-101');
    strict_1.default.ok(calls >= 4);
});
(0, node_test_1.default)('returns Skipped when the deterministic Xray test already exists', async () => {
    configure();
    globalThis.fetch = (async (_url, init) => {
        if (String(_url).endsWith('/authenticate')) {
            return new Response(JSON.stringify('bearer-token'), { status: 200 });
        }
        const body = JSON.parse(String(init?.body || '{}'));
        if (body.query?.includes('FindTest')) {
            return new Response(JSON.stringify({ data: { getTests: { total: 1, results: [{ issueId: '10421', jira: { key: 'HL-101' } }] } } }), { status: 200 });
        }
        throw new Error('Duplicate test should not reach create mutation');
    });
    const result = await new xrayClient_1.XrayClient().create({
        jiraProjectId: '10000',
        jiraProjectKey: 'HL',
        jiraBaseUrl: 'https://company.atlassian.net',
        storyKey: 'HL-100',
        testCase: {
            id: 'TC001',
            title: 'Verify login',
            category: 'Functional',
            steps: ['Log in'],
            expectedResult: 'Dashboard loads'
        }
    });
    strict_1.default.equal(result.status, 'Skipped');
    strict_1.default.equal(result.issueKey, 'HL-101');
});
//# sourceMappingURL=xrayClient.test.js.map