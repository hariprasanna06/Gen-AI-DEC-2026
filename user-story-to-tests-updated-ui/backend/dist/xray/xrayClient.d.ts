export declare class XrayError extends Error {
    status: number;
    constructor(message: string, status: number);
}
export interface XrayTestCase {
    id: string;
    title: string;
    category: string;
    steps: string[];
    testData?: string;
    expectedResult: string;
    precondition?: string;
    priority?: string;
}
export interface XrayCreateRequest {
    jiraProjectId: string;
    jiraProjectKey: string;
    jiraBaseUrl: string;
    storyKey: string;
    storyId?: string;
    testCase: XrayTestCase;
}
export interface XrayCreateResult {
    testCaseId: string;
    success: boolean;
    status: 'Created' | 'Failed' | 'Skipped' | 'Partial';
    issueId?: string;
    issueKey?: string;
    url?: string;
    error?: string;
}
export declare function isXrayEnabled(): boolean;
export declare class XrayClient {
    private baseUrl;
    private clientId;
    private clientSecret;
    private bearerToken?;
    private bearerExpiresAt;
    constructor();
    private authenticate;
    private httpDetail;
    private graphql;
    private marker;
    private findExisting;
    private description;
    private jiraUrl;
    create(req: XrayCreateRequest): Promise<XrayCreateResult>;
}
//# sourceMappingURL=xrayClient.d.ts.map