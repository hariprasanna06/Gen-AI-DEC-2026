import express from 'express'
import { z } from 'zod'
import { isXrayEnabled, XrayClient, XrayError } from '../xray/xrayClient'
import { isJiraEnabled, JiraClient, JiraError } from '../jira/jiraClient'

export const xrayRouter = express.Router()

const TestCaseSchema = z.object({
    id: z.string().min(1),
    title: z.string().min(1),
    category: z.string().min(1),
    steps: z.array(z.string()).min(1),
    testData: z.string().optional(),
    expectedResult: z.string().min(1),
    precondition: z.string().optional(),
    priority: z.string().optional()
})

const CreateSchema = z.object({
    jiraProjectId: z.string().trim().min(1),
    jiraProjectKey: z.string().trim().min(1),
    jiraBaseUrl: z.string().trim().url(),
    jiraEmail: z.string().trim().email().optional(),
    storyKey: z.string().trim().min(1),
    storyId: z.string().optional(),
    testCases: z.array(TestCaseSchema).min(1).max(50)
})

xrayRouter.use((_req, res, next) => {
    if (!isXrayEnabled()) {
        res.status(404).json({ error: 'Xray integration is not configured (XRAY_BASE_URL, XRAY_CLIENT_ID or XRAY_CLIENT_SECRET missing in .env)' })
        return
    }
    next()
})

xrayRouter.post('/create', async (req, res) => {
    const parsed = CreateSchema.safeParse(req.body)
    if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues.map(i => i.message).join(', ') })
        return
    }

    const client = new XrayClient()
    let jiraClient: JiraClient | undefined
    if (parsed.data.jiraEmail && isJiraEnabled()) {
        jiraClient = new JiraClient({
            email: parsed.data.jiraEmail,
            baseUrl: parsed.data.jiraBaseUrl
        })
    }

    const results = []
    for (const testCase of parsed.data.testCases) {
        try {
            let xrayResult = await client.create({
                jiraProjectId: parsed.data.jiraProjectId,
                jiraProjectKey: parsed.data.jiraProjectKey,
                jiraBaseUrl: parsed.data.jiraBaseUrl,
                storyKey: parsed.data.storyKey,
                storyId: parsed.data.storyId,
                testCase
            })

            if (jiraClient && xrayResult.issueKey && xrayResult.status !== 'Failed') {
                try {
                    const linkType = await jiraClient.resolveIssueLinkType('Test')
                    await jiraClient.createIssueLink(linkType.id, parsed.data.storyKey, xrayResult.issueKey)
                } catch (err) {
                    const error = err instanceof JiraError
                        ? err.message
                        : err instanceof Error ? err.message : 'Could not link the Xray Test to the Jira story'
                    xrayResult = {
                        ...xrayResult,
                        success: true,
                        status: 'Partial',
                        error: xrayResult.error ? `${xrayResult.error}; ${error}` : error
                    }
                }
            }

            results.push(xrayResult)
        } catch (err) {
            const error = err instanceof XrayError
                ? err.message
                : err instanceof Error ? err.message : 'Unexpected Xray error'
            console.error(`[Xray] Failed to create ${testCase.id}: ${error}`)
            results.push({
                testCaseId: testCase.id,
                success: false,
                status: 'Failed' as const,
                error
            })
        }
    }
    res.json({ success: results.every(result => result.success), results })
})
