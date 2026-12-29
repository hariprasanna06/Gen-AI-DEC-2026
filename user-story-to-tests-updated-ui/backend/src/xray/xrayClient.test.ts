/// <reference types="node" />
import test from 'node:test'
import assert from 'node:assert/strict'
import { isXrayEnabled, XrayClient } from './xrayClient'

const originalFetch = globalThis.fetch
const originalEnv = {
    XRAY_BASE_URL: process.env.XRAY_BASE_URL,
    XRAY_CLIENT_ID: process.env.XRAY_CLIENT_ID,
    XRAY_CLIENT_SECRET: process.env.XRAY_CLIENT_SECRET,
    XRAY_TEST_ISSUE_TYPE: process.env.XRAY_TEST_ISSUE_TYPE,
    XRAY_TEST_ISSUE_TYPE_ID: process.env.XRAY_TEST_ISSUE_TYPE_ID
}

test.after(() => {
    globalThis.fetch = originalFetch
    if (originalEnv.XRAY_BASE_URL === undefined) delete process.env.XRAY_BASE_URL
    else process.env.XRAY_BASE_URL = originalEnv.XRAY_BASE_URL
    if (originalEnv.XRAY_CLIENT_ID === undefined) delete process.env.XRAY_CLIENT_ID
    else process.env.XRAY_CLIENT_ID = originalEnv.XRAY_CLIENT_ID
    if (originalEnv.XRAY_CLIENT_SECRET === undefined) delete process.env.XRAY_CLIENT_SECRET
    else process.env.XRAY_CLIENT_SECRET = originalEnv.XRAY_CLIENT_SECRET
    if (originalEnv.XRAY_TEST_ISSUE_TYPE === undefined) delete process.env.XRAY_TEST_ISSUE_TYPE
    else process.env.XRAY_TEST_ISSUE_TYPE = originalEnv.XRAY_TEST_ISSUE_TYPE
    if (originalEnv.XRAY_TEST_ISSUE_TYPE_ID === undefined) delete process.env.XRAY_TEST_ISSUE_TYPE_ID
    else process.env.XRAY_TEST_ISSUE_TYPE_ID = originalEnv.XRAY_TEST_ISSUE_TYPE_ID
})

function configure() {
    process.env.XRAY_BASE_URL = 'https://xray.cloud.getxray.app'
    process.env.XRAY_CLIENT_ID = 'client-id'
    process.env.XRAY_CLIENT_SECRET = 'client-secret'
    delete process.env.XRAY_TEST_ISSUE_TYPE_ID
    process.env.XRAY_TEST_ISSUE_TYPE = 'Test'
}

test('isXrayEnabled requires all credentials', () => {
    delete process.env.XRAY_BASE_URL
    delete process.env.XRAY_CLIENT_ID
    delete process.env.XRAY_CLIENT_SECRET
    assert.equal(isXrayEnabled(), false)
    configure()
    assert.equal(isXrayEnabled(), true)
})

test('creates a Manual Test and returns actual Jira issue fields', async () => {
    configure()
    let calls = 0
    globalThis.fetch = (async (_url, init) => {
        calls++
        if (String(_url).endsWith('/authenticate')) {
            return new Response(JSON.stringify({ token: 'bearer-token' }), { status: 200, headers: { 'Content-Type': 'application/json' } })
        }
        const body = JSON.parse(String(init?.body || '{}'))
        if (body.query?.includes('FindTest')) {
            return new Response(JSON.stringify({ data: { getTests: { total: 0, results: [] } } }), { status: 200 })
        }
        if (body.query?.includes('CreateTest')) {
            assert.match(body.query, /UpdateTestTypeInput!/)
            assert.match(body.query, /CreateStepInput/)
            assert.deepEqual(body.variables?.steps, [
                { action: 'Enter valid credentials', data: 'Valid username and password', result: 'Step completed successfully' },
                { action: 'Click Login', data: 'Valid username and password', result: 'User lands on the dashboard' }
            ])
            assert.deepEqual(body.variables?.jira?.fields?.issuetype, { name: 'Test' })
            assert.equal(body.variables?.jira?.fields?.project?.key, 'HL')
            assert.equal(body.variables?.jira?.fields?.summary, 'Verify login with valid credentials')
            return new Response(JSON.stringify({ data: { createTest: { test: { issueId: '10421', jira: { key: 'HL-101' } }, warnings: [] } } }), { status: 200 })
        }
        return new Response(JSON.stringify({ data: { updateTestIssue: { warnings: [] } } }), { status: 200 })
    }) as typeof fetch

    const client = new XrayClient()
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
    })

    assert.equal(result.status, 'Created')
    assert.equal(result.issueId, '10421')
    assert.equal(result.issueKey, 'HL-101')
    assert.equal(result.url, 'https://company.atlassian.net/browse/HL-101')
    assert.ok(calls >= 3)
})

test('returns Skipped when the deterministic Xray test already exists', async () => {
    configure()
    globalThis.fetch = (async (_url, init) => {
        if (String(_url).endsWith('/authenticate')) {
            return new Response(JSON.stringify('bearer-token'), { status: 200 })
        }
        const body = JSON.parse(String(init?.body || '{}'))
        if (body.query?.includes('FindTest')) {
            return new Response(JSON.stringify({ data: { getTests: { total: 1, results: [{ issueId: '10421', jira: { key: 'HL-101' } }] } } }), { status: 200 })
        }
        throw new Error('Duplicate test should not reach create mutation')
    }) as typeof fetch

    const result = await new XrayClient().create({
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
    })

    assert.equal(result.status, 'Skipped')
    assert.equal(result.issueKey, 'HL-101')
})
