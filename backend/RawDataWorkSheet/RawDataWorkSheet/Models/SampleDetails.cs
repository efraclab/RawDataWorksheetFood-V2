namespace RawDataWorkSheet.Models
{
    public class SampleDetails
    {
        public string RegistrationNo { get; set; }
        public string SampleName { get; set; }
        public string SampleCode { get; set; }
        public string Lab { get; set; }
        public string Parameter { get; set; }
        public string ParaCode { get; set; }
        public string? GroupCode { get; set; }
        public string MethodName { get; set; }
        public string MethodCode { get; set; }
        public string RegistrationDate { get; set; }
        public string? MailingDate { get; set; }
        public string? TatDate { get; set; }
        public string? RecieptDate { get; set; }
        public string? AnalysisStartDate { get; set; }
        public string? AnalysisCompletionDate { get; set; }
        public string Status { get; set; }

        // Analyst assigned to this test in the ERP (TRN205.TRN2_ANALYSIST_NAME -> USERFILE).
        // AnalystUserId  = USERFILE.USERID      (example: USR618)
        // AnalystLoginId = USERFILE.USERLOGINID (example: EC57120)
        // AnalystName    = USERFILE.USERNAME
        // All three are null when the ERP has no analyst for the test.
        public string? AnalystUserId { get; set; }
        public string? AnalystLoginId { get; set; }
        public string? AnalystName { get; set; }
    }
}