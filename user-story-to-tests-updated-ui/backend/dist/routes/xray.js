"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.xrayRouter = void 0;
const express_1 = __importDefault(require("express"));
const zod_1 = require("zod");
const xrayClient_1 = require("../xray/xrayClient");
exports.xrayRouter = express_1.default.Router();
const TestCaseSchema = zod_1.z.object({
    id: zod_1.z.string().min(1),
    title: zod_1.z.string().min(1),
    category: zod_1.z.string().min(1),
    steps: zod_1.z.array(zod_1.z.string()).min(1),
    testData: zod_1.z.string().optional(),
    expectedResult: zod_1.z.string().min(1),
    precondition: zod_1.z.string().optional(),
    priority: zod_1.z.string().optional()
});
const CreateSchema = zod_1.z.object({
    jiraProjectId: zod_1.z.string().trim().min(1),
    jiraProjectKey: zod_1.z.string().trim().min(1),
    jiraBaseUrl: zod_1.z.string().trim().url(),
    storyKey: zod_1.z.string().trim().min(1),
    storyId: zod_1.z.string().optional(),
    testCases: zod_1.z.array(TestCaseSchema).min(1).max(50)
});
exports.xrayRouter.use((_req, res, next) => {
    if (!(0, xrayClient_1.isXrayEnabled)()) {
        res.status(404).json({ error: 'Xray integration is not configured (XRAY_BASE_URL, XRAY_CLIENT_ID or XRAY_CLIENT_SECRET missing in .env)' });
        return;
    }
    next();
});
exports.xrayRouter.post('/create', async (req, res) => {
    const parsed = CreateSchema.safeParse(req.body);
    if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues.map(i => i.message).join(', ') });
        return;
    }
    const client = new xrayClient_1.XrayClient();
    const results = [];
    for (const testCase of parsed.data.testCases) {
        try {
            results.push(await client.create({
                jiraProjectId: parsed.data.jiraProjectId,
                jiraProjectKey: parsed.data.jiraProjectKey,
                jiraBaseUrl: parsed.data.jiraBaseUrl,
                storyKey: parsed.data.storyKey,
                storyId: parsed.data.storyId,
                testCase
            }));
        }
        catch (err) {
            const error = err instanceof xrayClient_1.XrayError
                ? err.message
                : err instanceof Error ? err.message : 'Unexpected Xray error';
            console.error(`[Xray] Failed to create ${testCase.id}: ${error}`);
            results.push({
                testCaseId: testCase.id,
                success: false,
                status: 'Failed',
                error
            });
        }
    }
    res.json({ success: results.every(result => result.success), results });
});
//# sourceMappingURL=xray.js.map