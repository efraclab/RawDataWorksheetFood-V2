export interface SampleData {
    registrationNo: string;
    sampleName: string;
    sampleCode: string;
    lab: string;
    parameter: string;
    paraCode: string;
    groupCode?: string | null;
    methodName: string;
    methodCode: string;
    registrationDate: string;
    recieptDate: string;
    analysisStartDate: string;
    analysisCompletionDate: string;
    tatDate: string;

    // Analyst assigned to this test in the ERP (null when none).
    analystUserId?: string | null;
    analystLoginId?: string | null;
    analystName?: string | null;
}