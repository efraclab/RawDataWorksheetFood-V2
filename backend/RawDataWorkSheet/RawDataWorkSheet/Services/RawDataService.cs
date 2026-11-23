using RawDataWorkSheet.Models;
using RawDataWorkSheet.Models.Requests;
using RawDataWorkSheet.Repositories;

namespace RawDataWorkSheet.Services
{
    public class RawDataService : IRawDataService
    {

        private readonly IRawDataRepository _rawDataRepository;

        public RawDataService(IRawDataRepository rawDataRepository)
        {
            _rawDataRepository = rawDataRepository;
        }

        public async Task<IEnumerable<SampleDetails>> GetSampleDetailsByIdAsync(SampleDetailsRequest request)
        {
            if (string.IsNullOrWhiteSpace(request.RegNo))
                throw new ArgumentNullException(nameof(request.RegNo));

            if (string.IsNullOrWhiteSpace(request.Lab))
                throw new ArgumentNullException(nameof(request.Lab));

            request.Lab = MapLabToErpName(request.Lab);

            return await _rawDataRepository.GetSampleDetailsByIdAsync(request);
        }

        /// <summary>
        /// The search matches the lab name against the ERP department name (OCODEMST, CODETYPE 'DM').
        /// Some app lab names do not appear inside the ERP name, so they are translated here.
        /// RA lab = "Residue Lab" in the ERP.
        /// </summary>
        private static string MapLabToErpName(string lab)
        {
            var normalized = lab.Trim().ToLowerInvariant().Replace(" ", "").Replace("_", "").Replace("-", "");

            return normalized switch
            {
                "ra" or "ralab" => "Residue",
                _ => lab,
            };
        }

        //public async Task<IEnumerable<Instruments>> GetInstrumentsAsync()
        //{
        //    return await _rawDataRepository.GetInstrumentsAsync();
        //}

        //public async Task<IEnumerable<Chemicals>> GetChemicalsAsync()
        //{
        //    return await _rawDataRepository.GetChemicalsAsync();
        //}

        //public async Task<IEnumerable<Standard>> GetStandardsAsync()
        //{
        //    return await _rawDataRepository.GetStandardsAsync();
        //}

        //public async Task<IEnumerable<Columns>> GetCloumnsAsync()
        //{
        //    return await _rawDataRepository.GetColumnsAsync();
        //}
    }
}