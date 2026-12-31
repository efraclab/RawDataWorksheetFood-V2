import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence } from "framer-motion";
import { CheckCircle2, X } from "lucide-react";
import WorksheetShell from "./WorksheetShell";
import {
  worksheetService,
  type WorksheetDetail as WorksheetDetailData,
  type FetchWorksheetRequest,
} from "../worksheetService";
import FoodWorksheetHeader from "../../../plugins/food/components/worksheet/FoodWorksheetHeader";
import FoodWorksheetInfo from "../../../plugins/food/components/worksheet/FoodWorksheetInfo";
import FoodParameterManager from "../../../plugins/food/components/worksheet/FoodParameterManager";
import FoodParameterOverview from "../../../plugins/food/components/worksheet/FoodParameterOverview";
import AnalystSelectionDialog from "../../../plugins/food/components/dialogs/AnalystSelectionDialog";
import type { ParameterDetail } from "../../../plugins/food/models/ParameterDetail";
import type { SampleData } from "../../../plugins/food/models/SampleData";
import type { Analyst } from "../../../plugins/food/models/Analyst";
import FoodSystemSuitability from "../../../plugins/food/components/worksheet/FoodSystemSuitability";
import FoodParameterFiles from "../../../plugins/food/components/worksheet/FoodParameterFiles";
import type { SystemSuitability } from "../../../plugins/food/models/SystemSuitability";
import type { AttachedFile } from "../../../plugins/food/models/AttachedFile";
import FoodAdditionalInfo from "../../../plugins/food/components/worksheet/FoodAdditionalInfo";
import FoodInstrumentSection from "../../../plugins/food/components/worksheet/FoodInstrumentSection";
import FoodChemicalSection from "../../../plugins/food/components/worksheet/FoodChemicalSection";
import FoodStandardSection from "../../../plugins/food/components/worksheet/FoodStandardSection";
import FoodBufferPreparation from "../../../plugins/food/components/worksheet/FoodBufferPreparation";
import FoodMobilePhasePreparation from "../../../plugins/food/components/worksheet/FoodMobilePhasePreparation";
import FoodDiluentPreparation from "../../../plugins/food/components/worksheet/FoodDiluentPreparation";
import AnalysisLockSection from "../../../plugins/food/components/worksheet/AnalysisLockSection";
import PreparationEditorDialog from "../../../plugins/food/components/worksheet/PreparationEditorDialog";
import type { Instrument } from "../../../plugins/food/models/Instrument";
import type { Chemical } from "../../../plugins/food/models/Chemical";
import type { Standard } from "../../../plugins/food/models/Standard";
import type { WorksheetInstrument } from "../../../plugins/food/models/WorksheetInstrument";
import type { WorksheetChemical } from "../../../plugins/food/models/WorksheetChemical";
import type { WorksheetStandard } from "../../../plugins/food/models/WorksheetStandard";
import type { BufferPreparation } from "../../../plugins/food/models/BufferPreparation";
import type { MobilePhasePreparation } from "../../../plugins/food/models/MobilePhasePreparation";
import type { DiluentPreparation } from "../../../plugins/food/models/DiluentPreparation";
import CopyFromWorksheetDialog from "../../../plugins/food/components/worksheet/Copyfromworksheetdialog";
import SubmitDialog from "../../../plugins/food/components/dialogs/SubmitDialog";
import WorkflowActionDialog from "../../../plugins/food/components/dialogs/WorkflowActionDialog";
import CompleteAnalysisDialog from "../../../plugins/food/components/dialogs/CompleteAnalysisDialog";
import ApproveWorksheetDialog from "../../../plugins/food/components/dialogs/ApproveWorksheetDialog";
import PreparationEngine, { type PreparationEngineHandle } from "../../preparation-engine/components/PreparationEngine";
import type { PreparationModuleDefinition } from "../../preparation/ui/PreparationModuleDefinition";
import { foodPreparationModuleRegistry } from "../../../plugins/food/preparation-engine/foodPreparationModuleRegistry";
import { setRaWorksheetKey } from "../../../plugins/ra/preparations/group/raWorksheetKey";
import FoodPrintReport from "../../../plugins/food/reporting/FoodPrintReport";

interface WorksheetDetailsProps {
  worksheetId: string;
  lab?: string;
  preparationRegistry?: readonly PreparationModuleDefinition[];
}


interface PersistedFilePayload {
  id: number;
  parameterId?: number;
  preparationType: string;
  label: string;
  fileName: string;
  fileDataBase64?: string;
}

function normalizeBase64(value: unknown): string | null {
  if (typeof value !== "string") return null;

  const trimmed = value.trim();
  if (!trimmed) return null;

  const base64 = trimmed
    .replace(/^data:[^;]+;base64,/i, "")
    .trim();

  if (!base64 || base64.length % 4 !== 0) return null;
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(base64)) return null;

  return base64;
}

/**
 * Existing files returned by the API have an id > 0. They are already
 * persisted on the server, so Save Draft must not send their possibly
 * missing/legacy fileDataBase64 back to the API.
 *
 * New files are created by WorksheetFileAttacher with id === 0 and must
 * contain a real Base64 payload.
 */
function toFilePayload(
  file: any,
  defaults: {
    id?: number;
    parameterId?: number;
    preparationType: string;
    label: string;
    fileName?: string;
  }
): PersistedFilePayload | null {
  const originalId =
    typeof file?.id === "number" && Number.isFinite(file.id)
      ? file.id
      : typeof defaults.id === "number"
        ? defaults.id
        : 0;

  const isExistingServerFile = originalId > 0;
  const base64 = normalizeBase64(file?.fileDataBase64);

  const fileName = String(
    file?.fileName ??
      file?.name ??
      defaults.fileName ??
      ""
  ).trim();

  if (!fileName) return null;

  const payload: PersistedFilePayload = {
    id: isExistingServerFile ? originalId : 0,
    ...(typeof defaults.parameterId === "number"
      ? { parameterId: defaults.parameterId }
      : {}),
    preparationType:
      String(file?.preparationType ?? defaults.preparationType),
    label: String(file?.label ?? defaults.label),
    fileName,
  };

  if (base64) {
    payload.fileDataBase64 = base64;
  } else if (!isExistingServerFile) {
    // A newly added file cannot be persisted without its actual contents.
    return null;
  }

  return payload;
}


/**
 * Instruments, Reagents & Chemicals and Standards sections (and "Copy from
 * Worksheet", which only copies those three) are hidden on the worksheet.
 * Their state and save logic are kept, so data already saved is not lost.
 * Set to true to show them again.
 */
const SHOW_REFERENCE_SECTIONS = false;

/**
 * Additional Info, Buffer, Mobile Phase and Diluent Preparation are hidden on
 * the worksheet. Their state and save logic are kept, so saved data is not lost.
 * Set to true to show them again.
 */
const SHOW_EXTRA_PREPARATION_SECTIONS = false;

// System Suitability and Parameter Files are hidden. Set to true to show them again.
const SHOW_SUITABILITY_AND_FILES = false;

export default function WorksheetDetails({
  worksheetId,
  lab,
  preparationRegistry,
}: WorksheetDetailsProps) {
  // ============================================================
  // STATE
  // ============================================================

  const [worksheet, setWorksheet] =
    useState<WorksheetDetailData | null>(null);

  const [isLoading, setIsLoading] =
    useState(true);

  const [error, setError] =
    useState<string | null>(null);

  // ============================================================
  // FOOD PARAMETER MANAGEMENT
  // ============================================================

  const [addedParameters, setAddedParameters] =
    useState<ParameterDetail[]>([]);

  const [expandedParameterId, setExpandedParameterId] =
    useState<number | null>(null);

  const [preparationLockedPerParam, setPreparationLockedPerParam] =
    useState<Record<number, boolean>>({});

  const [availableParameters, setAvailableParameters] =
    useState<SampleData[]>([]);

  const [showCopyWorksheetDialog, setShowCopyWorksheetDialog] = useState(false);
  const [showFoodPrintReport, setShowFoodPrintReport] = useState(false);

  const preparationEngineRef = useRef<PreparationEngineHandle | null>(null);

  const activePreparationRegistry =
    preparationRegistry ?? foodPreparationModuleRegistry;

  // ============================================================
  // V1 ANALYST ASSIGNMENT WORKFLOW
  // A newly selected parameter is kept pending until an analyst
  // is selected and confirmed.
  // ============================================================

  const [showAnalystDialog, setShowAnalystDialog] =
    useState(false);

  const [pendingParameter, setPendingParameter] =
    useState<ParameterDetail | null>(null);

  const [analysts, setAnalysts] =
    useState<Analyst[]>([]);

  // Latest persisted status for each parameter.
  // This must remain separate from addedParameters because workflow actions
  // can update a parameter status before the worksheet is refreshed.
  const [parameterStatusPerParam, setParameterStatusPerParam] =
    useState<Record<number, string>>({});

  // ============================================================
  // V1 WORKFLOW / LOCK STATE
  // ============================================================
  const [showSubmitDialog, setShowSubmitDialog] = useState(false);
  const [showSubmitForQADialog, setShowSubmitForQADialog] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSubmittingForQA, setIsSubmittingForQA] = useState(false);
  const [showStartAnalysisDialog, setShowStartAnalysisDialog] = useState(false);
  const [showCompleteAnalysisDialog, setShowCompleteAnalysisDialog] = useState(false);
  const [showApproveDialog, setShowApproveDialog] = useState(false);
  const [showRevisionDialog, setShowRevisionDialog] = useState(false);
  const [showQARevisionDialog, setShowQARevisionDialog] = useState(false);
  const [showApproveWorksheetDialog, setShowApproveWorksheetDialog] = useState(false);
  const [isStartingAnalysis, setIsStartingAnalysis] = useState(false);
  const [isCompletingAnalysis, setIsCompletingAnalysis] = useState(false);
  const [isApproving, setIsApproving] = useState(false);
  const [isRequestingRevision, setIsRequestingRevision] = useState(false);
  const [isQARequestingRevision, setIsQARequestingRevision] = useState(false);
  const [isApprovingWorksheet, setIsApprovingWorksheet] = useState(false);
  const [parameterForAnalysis, setParameterForAnalysis] = useState<ParameterDetail | null>(null);
  const [parameterForApproval, setParameterForApproval] = useState<ParameterDetail | null>(null);
  const [remarksByAnalystPerParam, setRemarksByAnalystPerParam] = useState<Record<number, string>>({});
  const [remarksByReviewerPerParam, setRemarksByReviewerPerParam] = useState<Record<number, string | null>>({});
  const [remarksQAPerParam, setRemarksQAPerParam] = useState<Record<number, string | null>>({});
  const [revisionStartedParams, setRevisionStartedParams] = useState<Set<number>>(new Set());
  const [workflowToast, setWorkflowToast] = useState<string | null>(null);
  const [workflowToastType, setWorkflowToastType] = useState<"success" | "error">("success");

  const showWorkflowToast = (message: string, type: "success" | "error" = "success") => {
    setWorkflowToast(message);
    setWorkflowToastType(type);
    window.setTimeout(() => setWorkflowToast(null), 4000);
  };

  // ============================================================
  // V1 SYSTEM SUITABILITY / PARAMETER FILES
  // State is maintained per parameter exactly like V1.
  // ============================================================

  const [systemSuitabilityPerParam, setSystemSuitabilityPerParam] =
    useState<Record<number, SystemSuitability[]>>({});

  const [showSystemSuitability, setShowSystemSuitability] =
    useState<Record<number, boolean>>({});

  const [showParamFiles, setShowParamFiles] =
    useState<Record<number, boolean>>({});

  const showParamFilesForParameter = (parameterId: number) =>
    Boolean(showParamFiles[parameterId]);

  const [filesPerParam, setFilesPerParam] =
    useState<Record<number, Record<string, AttachedFile[]>>>({});

  const PARAM_LEVEL_KEY = "param_level";

  const getParamLevelFiles = (parameterId: number): AttachedFile[] =>
    (filesPerParam[parameterId] ?? {})[PARAM_LEVEL_KEY] ?? [];

  const updateFilesForSlot = (
    parameterId: number,
    slotKey: string,
    updater: (prev: AttachedFile[]) => AttachedFile[]
  ) => {
    setFilesPerParam((prev) => ({
      ...prev,
      [parameterId]: {
        ...(prev[parameterId] ?? {}),
        [slotKey]: updater(
          (prev[parameterId] ?? {})[slotKey] ?? []
        ),
      },
    }));
  };

  const handleAddParamFiles = (
    parameterId: number,
    newFiles: AttachedFile[]
  ) => {
    updateFilesForSlot(
      parameterId,
      PARAM_LEVEL_KEY,
      (prev) => [...prev, ...newFiles]
    );
  };

  const handleRemoveParamFile = (
    parameterId: number,
    index: number
  ) => {
    updateFilesForSlot(
      parameterId,
      PARAM_LEVEL_KEY,
      (prev) => prev.filter((_, i) => i !== index)
    );
  };

  const createNewSystemSuitability = (
    index: number
  ): SystemSuitability => ({
    id: Date.now() + index,
    label: `System Suitability ${index + 1}`,
    steps: [
      { name: "RSD Area", value1: "", value2: "", value3: "", value4: "" },
      { name: "RSD Retention time", value1: "", value2: "", value3: "", value4: "" },
      { name: "Tailing factor", value1: "", value2: "", value3: "", value4: "" },
      { name: "Resolution", value1: "", value2: "", value3: "", value4: "" },
      { name: "Theorital Plate count", value1: "", value2: "", value3: "", value4: "" },
      { name: "Peak to Valley ratio", value1: "", value2: "", value3: "", value4: "" },
    ],
  });

  const handleAddSystemSuitability = (parameterId: number) => {
    setSystemSuitabilityPerParam((prev) => {
      const current = prev[parameterId] || [];
      return {
        ...prev,
        [parameterId]: [
          ...current,
          createNewSystemSuitability(current.length),
        ],
      };
    });
  };

  const handleRemoveSystemSuitability = (
    parameterId: number,
    suitabilityId: number
  ) => {
    setSystemSuitabilityPerParam((prev) => {
      const updated = (prev[parameterId] || [])
        .filter((ss) => ss.id !== suitabilityId)
        .map((ss, index) => ({
          ...ss,
          label: `System Suitability ${index + 1}`,
        }));

      return { ...prev, [parameterId]: updated };
    });
  };

  const handleSystemSuitabilityStepChange = (
    parameterId: number,
    suitabilityId: number,
    stepName: string,
    field: "value1" | "value2" | "value3" | "value4",
    newValue: string
  ) => {
    setSystemSuitabilityPerParam((prev) => ({
      ...prev,
      [parameterId]: (prev[parameterId] || []).map((ss) =>
        ss.id !== suitabilityId
          ? ss
          : {
              ...ss,
              steps: ss.steps.map((step) =>
                step.name === stepName
                  ? { ...step, [field]: newValue }
                  : step
              ),
            }
      ),
    }));
  };

  const handleAddSystemSuitabilityStep = (
    parameterId: number,
    suitabilityId: number,
    stepName: string,
    limitType?: string
  ) => {
    setSystemSuitabilityPerParam((prev) => ({
      ...prev,
      [parameterId]: (prev[parameterId] || []).map((ss) => {
        if (ss.id !== suitabilityId) return ss;
        if (ss.steps.some((step) => step.name === stepName)) return ss;

        return {
          ...ss,
          steps: [
            ...ss.steps,
            {
              name: stepName,
              limitType,
              value1: "",
              value2: "",
              value3: "",
              value4: "",
            },
          ],
        };
      }),
    }));
  };

  const handleRemoveSystemSuitabilityStep = (
    parameterId: number,
    suitabilityId: number,
    stepName: string
  ) => {
    setSystemSuitabilityPerParam((prev) => ({
      ...prev,
      [parameterId]: (prev[parameterId] || []).map((ss) =>
        ss.id !== suitabilityId
          ? ss
          : {
              ...ss,
              steps: ss.steps.filter((step) => step.name !== stepName),
            }
      ),
    }));
  };

  // ============================================================
  // V1 REFERENCE DATA / PARAMETER SECTION STATE
  // ============================================================

  const [addedInstruments, setAddedInstruments] =
    useState<Record<number, WorksheetInstrument[]>>({});
  const [addedChemicals, setAddedChemicals] =
    useState<Record<number, WorksheetChemical[]>>({});
  const [addedStandards, setAddedStandards] =
    useState<Record<number, WorksheetStandard[]>>({});

  const [showInstrumentDropdown, setShowInstrumentDropdown] =
    useState(false);
  const [instrumentSearch, setInstrumentSearch] = useState("");
  const instrumentRef = useRef<HTMLDivElement>(null);

  const [showChemicalDropdown, setShowChemicalDropdown] =
    useState(false);
  const [chemicalSearch, setChemicalSearch] = useState("");
  const chemicalRef = useRef<HTMLDivElement>(null);

  const [showStandardDropdown, setShowStandardDropdown] =
    useState(false);
  const [standardSearch, setStandardSearch] = useState("");
  const standardRef = useRef<HTMLDivElement>(null);

  const [showAdditionalInfo, setShowAdditionalInfo] =
    useState<Record<number, boolean>>({});
  const [additionalInfoPerParam, setAdditionalInfoPerParam] =
    useState<Record<number, string>>({});

  const [bufferPreparationPerParam, setBufferPreparationPerParam] =
    useState<Record<number, BufferPreparation[]>>({});
  const [showBufferPreparation, setShowBufferPreparation] =
    useState<Record<number, boolean>>({});

  const [mobilePhasePerParam, setMobilePhasePerParam] =
    useState<Record<number, MobilePhasePreparation[]>>({});
  const [showMobilePhasePreparation, setShowMobilePhasePreparation] =
    useState<Record<number, boolean>>({});
  const [showMobilePhaseDialog, setShowMobilePhaseDialog] =
    useState<Record<number, boolean>>({});
  const [editingMobilePhasePrepId, setEditingMobilePhasePrepId] =
    useState<string | null>(null);

  const [diluentPreparationsPerParam, setDiluentPreparationsPerParam] =
    useState<Record<number, DiluentPreparation[]>>({});
  const [showDiluentPreparation, setShowDiluentPreparation] =
    useState<Record<number, boolean>>({});
  const [showDiluentPrepDialog, setShowDiluentPrepDialog] =
    useState<Record<number, boolean>>({});
  const [editingDiluentPrepId, setEditingDiluentPrepId] =
    useState<string | null>(null);

  // ============================================================
  // REFERENCE DATA
  //
  // These catalogues are worksheet-independent master/reference data.
  // V1 loads them from the existing reference-data endpoints.
  // V2 therefore loads them here rather than expecting WorksheetDetails'
  // parent route to pass them as props.
  // ============================================================

  const [instruments, setInstruments] = useState<Instrument[]>([]);
  const [chemicals, setChemicals] = useState<Chemical[]>([]);
  const [standards, setStandards] = useState<Standard[]>([]);
  const [isReferenceDataLoading, setIsReferenceDataLoading] = useState(true);
  const [referenceDataError, setReferenceDataError] =
    useState<string | null>(null);

  const searchFilteredInstruments = instruments.filter((item) =>
    String(item.name ?? "")
      .toLowerCase()
      .includes(instrumentSearch.toLowerCase())
  );

  const searchFilteredChemicals = chemicals.filter((item) =>
    String(item.name ?? "")
      .toLowerCase()
      .includes(chemicalSearch.toLowerCase())
  );

  const searchFilteredStandards = standards.filter((item) =>
    String(item.name ?? "")
      .toLowerCase()
      .includes(standardSearch.toLowerCase())
  );

  // Load the three V1 reference-data catalogues once when the worksheet
  // opens. Promise.allSettled keeps each catalogue independent, so one
  // failing endpoint (e.g. /api/standards) does not discard the others.
  useEffect(() => {
    let cancelled = false;

    const loadReferenceData = async () => {
      setIsReferenceDataLoading(true);
      setReferenceDataError(null);

      try {
        const [instrumentRes, chemicalRes, standardRes] =
          await Promise.allSettled([
            worksheetService.getInstruments(),
            worksheetService.getChemicals(),
            worksheetService.getStandards(),
          ]);

        if (cancelled) return;

        if (instrumentRes.status === "fulfilled") setInstruments(instrumentRes.value);
        if (chemicalRes.status === "fulfilled") setChemicals(chemicalRes.value);
        if (standardRes.status === "fulfilled") setStandards(standardRes.value);

        const failed = [
          instrumentRes.status === "rejected" && "instruments",
          chemicalRes.status === "rejected" && "chemicals",
          standardRes.status === "rejected" && "standards",
        ].filter(Boolean);

        if (failed.length > 0) {
          console.error("Error loading worksheet reference data:", {
            instruments: instrumentRes.status === "rejected" ? instrumentRes.reason : null,
            chemicals: chemicalRes.status === "rejected" ? chemicalRes.reason : null,
            standards: standardRes.status === "rejected" ? standardRes.reason : null,
          });
          setReferenceDataError(`Failed to load: ${failed.join(", ")}.`);
        }
      } catch (err: any) {
        if (cancelled) return;

        console.error("Error loading worksheet reference data:", err);
        setReferenceDataError(
          err?.message ?? "Failed to load reference data."
        );
      } finally {
        if (!cancelled) {
          setIsReferenceDataLoading(false);
        }
      }
    };

    loadReferenceData();

    return () => {
      cancelled = true;
    };
  }, []);

  const formatDate = (date: string | null) => {
    if (!date) return "-";
    const parsed = new Date(date);
    if (Number.isNaN(parsed.getTime())) return date;
    return parsed.toLocaleDateString();
  };


  // ============================================================
  // LOAD ANALYSTS
  // V1 loads the analyst catalogue when the worksheet page opens.
  // ============================================================

  useEffect(() => {
    let cancelled = false;

    const loadAnalysts = async () => {
      try {
        const result = await worksheetService.getAnalysts();

        if (!cancelled) {
          setAnalysts(result);
        }
      } catch (err) {
        console.error("Error loading analysts:", err);
      }
    };

    loadAnalysts();

    return () => {
      cancelled = true;
    };
  }, []);

  // ============================================================
  // LOAD WORKSHEET
  // ============================================================

  useEffect(() => {
    let cancelled = false;

    const loadWorksheet = async () => {
      if (!worksheetId) {
        setError("No worksheet ID provided.");
        setIsLoading(false);
        return;
      }

      setIsLoading(true);
      setError(null);

      try {
        const request: FetchWorksheetRequest = {
          employeeId:
            localStorage.getItem("EmployeeId") ?? "",

          role:
            localStorage.getItem("Role") ?? "",
        };

        const worksheetData =
          await worksheetService.getById(
            worksheetId,
            request
          );

        if (cancelled) {
          return;
        }

        if (!worksheetData) {
          setWorksheet(null);
          setError("Worksheet not found.");
          return;
        }

        setWorksheet(worksheetData);

        // ============================================================
        // LOAD AVAILABLE FOOD PARAMETERS
        //
        // V1 uses a separate /sample-details request to populate
        // the parameter catalogue. Do NOT use worksheet.sample.parameters
        // for this purpose.
        // ============================================================

        const availableSamples =
  await worksheetService.getAvailableParameters({
    regNo:
      worksheetData.sample?.registrationNo ?? "",
    lab:
      (typeof worksheetData.sample?.lab === "string"
        ? worksheetData.sample.lab
        : lab) ?? "Food Lab",
  });

        if (cancelled) {
          return;
        }

        setAvailableParameters(availableSamples);

        // Preserve all parameter data returned by the existing V2 API.
        // The manager receives the V1-compatible ParameterDetail shape.
        const restoredParameters = (worksheetData.parameters ?? []).map(
          (parameter: any, index: number) => ({
            ...parameter,
            id:
              typeof parameter?.id === "number"
                ? parameter.id
                : typeof parameter?.parameterId === "number"
                  ? parameter.parameterId
                  : Date.now() + index,
            preparationCompletedBy:
              parameter?.preparationCompletedBy ?? null,
            preparationCompletedAt:
              parameter?.preparationCompletedAt ?? null,
            remarksByAnalyst:
              parameter?.remarksByAnalyst ?? null,
            paraCode:
              parameter?.paraCode ??
              parameter?.parameterCode ??
              null,
            parameterName:
              parameter?.parameterName ??
              parameter?.name ??
              parameter?.parameter ??
              null,
            methodCode:
              parameter?.methodCode ?? null,
            methodName:
              parameter?.methodName ??
              parameter?.method ??
              null,
            analyzedBy:
              parameter?.analyzedBy ?? null,
            approvedByReviewer:
              parameter?.approvedByReviewer ?? null,
            analyzedByName:
              parameter?.analyzedByName ?? null,
            approvedByReviewerName:
              parameter?.approvedByReviewerName ?? null,
            analysisStartDate:
              parameter?.analysisStartDate ?? null,
            analysisCompletionDate:
              parameter?.analysisCompletionDate ?? null,
            analysisObservationDate:
              parameter?.analysisObservationDate ?? null,
            approvedAtReviewer:
              parameter?.approvedAtReviewer ?? null,
            approvedByQAName:
              parameter?.approvedByQAName ?? null,
            approvedByQA:
              parameter?.approvedByQA ?? null,
            approvedAtQA:
              parameter?.approvedAtQA ?? null,
            remarksByReviewer:
              parameter?.remarksByReviewer ?? null,
            remarksByQA:
              parameter?.remarksByQA ?? null,
            submittedQaByName:
              parameter?.submittedQaByName ?? null,
            submittedQaBy:
              parameter?.submittedQaBy ?? null,
            status:
              parameter?.status ?? "CREATED",
            additional_info:
              parameter?.additional_info ?? null,
            other_info:
              parameter?.other_info ?? null,
            instruments:
              parameter?.instruments ?? [],
            chemicals:
              parameter?.chemicals ?? [],
            standards:
              parameter?.standards ?? [],
            internalStandards:
              parameter?.internalStandards ?? [],
            media:
              parameter?.media ?? [],
            preparations:
              parameter?.preparations ?? [],
            calculations:
              parameter?.calculations ?? [],
            files:
              parameter?.files ?? [],
          })
        ) as ParameterDetail[];

        
    const restoredInstruments: Record<number, WorksheetInstrument[]> = {};
    const restoredChemicals: Record<number, WorksheetChemical[]> = {};
    const restoredStandards: Record<number, WorksheetStandard[]> = {};
    const restoredAdditionalInfo: Record<number, string> = {};
    const restoredShowAdditionalInfo: Record<number, boolean> = {};
    const restoredBuffers: Record<number, BufferPreparation[]> = {};
    const restoredShowBuffer: Record<number, boolean> = {};
    const restoredMobiles: Record<number, MobilePhasePreparation[]> = {};
    const restoredShowMobile: Record<number, boolean> = {};
    const restoredDiluents: Record<number, DiluentPreparation[]> = {};
    const restoredShowDiluent: Record<number, boolean> = {};
    const restoredShowSystemSuitability: Record<number, boolean> = {};

    const restoredSuitabilities: Record<number, SystemSuitability[]> = {};
    const restoredParamFiles: Record<number, Record<string, AttachedFile[]>> = {};

    restoredParameters.forEach((parameter: any) => {
      const parameterId = parameter.id as number;
      // V1 stores System Suitability inside the generic
      // `preparations` collection using preparationCategory
      // `system_suitability`. Some older responses may also expose
      // systemSuitabilities/systemSuitability directly, so support both.
      const preparationsForParameter = Array.isArray(parameter?.preparations)
        ? parameter.preparations
        : [];

      const rawSuitabilitiesFromPreparations = preparationsForParameter
        .filter(
          (item: any) =>
            String(item?.preparationCategory ?? "").toLowerCase() ===
            "system_suitability"
        )
        .map((item: any, index: number) => {
          let steps = item?.steps;

          if (typeof steps === "string") {
            try {
              steps = JSON.parse(steps);
            } catch {
              steps = [];
            }
          }

          return {
            id: Number(item?.id ?? Date.now() + index),
            label: item?.label ?? `System Suitability ${index + 1}`,
            steps: Array.isArray(steps) ? steps : [],
          } as SystemSuitability;
        });

      const rawSuitabilities =
        rawSuitabilitiesFromPreparations.length > 0
          ? rawSuitabilitiesFromPreparations
          : (parameter?.systemSuitabilities ??
            parameter?.systemSuitability ??
            []);

      if (Array.isArray(rawSuitabilities)) {
        restoredSuitabilities[parameterId] =
          rawSuitabilities as SystemSuitability[];
      }

      if (Array.isArray(parameter?.files)) {
        restoredParamFiles[parameterId] = {
          [PARAM_LEVEL_KEY]: parameter.files.map((file: any) => ({
            id: typeof file?.id === "number" ? file.id : 0,
            fileName: file?.fileName ?? "",
            fileDataBase64: file?.fileDataBase64 ?? null,
            preparationType: file?.preparationType ?? null,
            label: file?.label ?? "Other Files",
          })),
        };
      }
    });

    setSystemSuitabilityPerParam(restoredSuitabilities);
    setFilesPerParam(restoredParamFiles);

    restoredParameters.forEach((parameter: ParameterDetail) => {
      restoredInstruments[parameter.id] = parameter.instruments ?? [];
      restoredChemicals[parameter.id] = parameter.chemicals ?? [];
      restoredStandards[parameter.id] = parameter.standards ?? [];

      restoredAdditionalInfo[parameter.id] =
        (parameter as any).additionalInfo ??
        (parameter as any).additional_info ??
        "";
      const restoredAdditionalInfoValue =
        (parameter as any).additionalInfo ??
        (parameter as any).additional_info ??
        (parameter as any).other_info ??
        "";

      restoredAdditionalInfo[parameter.id] =
        typeof restoredAdditionalInfoValue === "string"
          ? restoredAdditionalInfoValue
          : String(restoredAdditionalInfoValue ?? "");

      // If the API does not return the UI toggle flag, infer Active from
      // persisted text. This is required for the existing V1 backend
      // response, which returns additional_info but may omit the flag.
      restoredShowAdditionalInfo[parameter.id] =
        Boolean(
          (parameter as any).showAdditionalInfo ??
          (parameter as any).show_additional_info ??
          String(restoredAdditionalInfo[parameter.id]).trim().length > 0
        );

      const preparations = Array.isArray(parameter.preparations)
        ? parameter.preparations
        : [];

      const buffers = preparations
        .filter((item: any) => item?.preparationCategory === "buffer")
        .map((item: any, index: number) => ({
          id: Number(item?.id ?? Math.floor(Math.random() * 1000000) + index),
          label: item?.label ?? `Buffer Preparation ${index + 1}`,
          steps:
            typeof item?.steps === "string"
              ? (() => {
                  try {
                    return JSON.parse(item.steps);
                  } catch {
                    return [];
                  }
                })()
              : Array.isArray(item?.steps)
                ? item.steps
                : [],
        }));

      const mobiles = preparations
        .filter((item: any) => item?.preparationCategory === "mobile_phase")
        .map((item: any, index: number) => ({
          id: String(item?.id ?? `${parameter.id}-mobile-${index}`),
          label: item?.label ?? `Mobile Phase Preparation ${index + 1}`,
          content: item?.content ?? "",
        }));

      const diluents = preparations
        .filter((item: any) => item?.preparationCategory === "diluent")
        .map((item: any, index: number) => ({
          id: String(item?.id ?? `${parameter.id}-diluent-${index}`),
          label: item?.label ?? `Diluent Preparation ${index + 1}`,
          content: item?.content ?? "",
        }));

      restoredBuffers[parameter.id] = buffers;
      restoredShowBuffer[parameter.id] = buffers.length > 0;
      restoredMobiles[parameter.id] = mobiles;
      restoredShowMobile[parameter.id] = mobiles.length > 0;
      restoredDiluents[parameter.id] = diluents;
      restoredShowDiluent[parameter.id] = diluents.length > 0;

      restoredShowAdditionalInfo[parameter.id] =
        Boolean(
          (parameter as any).showAdditionalInfo ??
          (parameter as any).show_additional_info ??
          String(restoredAdditionalInfo[parameter.id] ?? "").trim().length > 0
        );

      restoredShowSystemSuitability[parameter.id] =
        Boolean(
          (parameter as any).showSystemSuitability ??
          (parameter as any).show_system_suitability ??
          (restoredSuitabilities[parameter.id] ?? []).length > 0
        );
    });

    setAddedInstruments(restoredInstruments);
    setAddedChemicals(restoredChemicals);
    setAddedStandards(restoredStandards);
    setAdditionalInfoPerParam(restoredAdditionalInfo);
    setShowAdditionalInfo(restoredShowAdditionalInfo);
    setBufferPreparationPerParam(restoredBuffers);
    setShowBufferPreparation(restoredShowBuffer);
    setMobilePhasePerParam(restoredMobiles);
    setShowMobilePhasePreparation(restoredShowMobile);
    setDiluentPreparationsPerParam(restoredDiluents);
    setShowDiluentPreparation(restoredShowDiluent);
    setShowSystemSuitability(restoredShowSystemSuitability);

    const restoredStatus: Record<number, string> = {};
    const restoredAnalystRemarks: Record<number, string> = {};
    const restoredReviewerRemarks: Record<number, string | null> = {};
    const restoredQARemarks: Record<number, string | null> = {};
    restoredParameters.forEach((parameter: any) => {
      restoredStatus[parameter.id] = String(parameter.status ?? "CREATED");
      const analyst = parameter.remarksByAnalyst ?? parameter.remarks_by_analyst ?? parameter.analystComment ?? parameter.analyst_comment;
      const reviewer = parameter.remarksByReviewer ?? parameter.remarks_by_reviewer;
      const qa = parameter.remarksByQA ?? parameter.remarks_by_qa;
      if (analyst) restoredAnalystRemarks[parameter.id] = String(analyst);
      if (reviewer) restoredReviewerRemarks[parameter.id] = String(reviewer);
      if (qa) restoredQARemarks[parameter.id] = String(qa);
    });
    setParameterStatusPerParam(restoredStatus);
    setRemarksByAnalystPerParam(restoredAnalystRemarks);
    setRemarksByReviewerPerParam(restoredReviewerRemarks);
    setRemarksQAPerParam(restoredQARemarks);
    setPreparationLockedPerParam(Object.fromEntries(
      restoredParameters.map((parameter: any) => [
        parameter.id, [
          "analysis pending", "analysis completed", "analysis revision",
          "analysis revision started", "approved"
        ].includes(String(parameter.status ?? "").trim().toLowerCase().replace(/[_-]+/g, " ").replace(/\s+/g, " "))
      ])
    ));
    setAddedParameters(restoredParameters);

    // V1 behavior: after restoring a worksheet with parameters,
    // automatically open the first parameter. This also gives the
    // PreparationEngine a mounted parameter context so restored LOD
    // state can be displayed.
    setExpandedParameterId(
      restoredParameters.length > 0
        ? restoredParameters[0].id
        : null
    );
      } catch (err: any) {
        if (cancelled) {
          return;
        }

        console.error(
          "Error loading worksheet:",
          err
        );

        setError(
          err?.message ??
            "Failed to load worksheet."
        );
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    };

    loadWorksheet();

    return () => {
      cancelled = true;
    };
  }, [worksheetId]);

  // ============================================================
  // BASIC WORKSHEET DATA
  // ============================================================

  const sample = worksheet?.sample;
  const sampleData = sample as any;

  const displayWorksheetId =
    typeof sample?.worksheetId === "string"
      ? sample.worksheetId
      : worksheetId;

  // RA lab: all parameters of this worksheet share one automatic Sample Weight.
  setRaWorksheetKey(displayWorksheetId);

  const displayLab =
    typeof sample?.lab === "string"
      ? sample.lab
      : lab ?? "Food Lab";

  const registrationNo =
    typeof sample?.registrationNo === "string"
      ? sample.registrationNo
      : "";

  const sampleName =
    typeof sample?.sampleName === "string"
      ? sample.sampleName
      : "";

  const worksheetStatus =
    typeof sample?.status === "string"
      ? sample.status
      : "Draft";

  const dueDate =
    typeof sampleData?.dueDate === "string"
      ? sampleData.dueDate
      : typeof sampleData?.due_date === "string"
        ? sampleData.due_date
        : "—";

  // ============================================================
  // PARAMETERS
  // ============================================================

  

  const parameterCount =
    addedParameters.length;

  // V1 filters the separately-loaded /sample-details catalogue
  // so parameters already on this worksheet are not offered again.
  const availableToAdd = useMemo(() => {
    return availableParameters.filter(
      (parameter) =>
        !addedParameters.some(
          (added) =>
            added.paraCode === parameter.paraCode
        )
    );
  }, [availableParameters, addedParameters]);

  // V1 selects the parameter whose card is currently expanded.
  // The overview is rendered below the parameter manager.
  const selectedParameter =
    expandedParameterId === null
      ? null
      : addedParameters.find(
          (parameter) => parameter.id === expandedParameterId
        ) ?? null;

  const preparationEngineWorksheet = useMemo(() => (selectedParameter ? { ...selectedParameter, preparationCompletedAt: null } : null), [selectedParameter]);

  const normalizeSectionStatus = (value: string | null | undefined) =>
    String(value ?? "")
      .trim()
      .toLowerCase()
      .replace(/[_-]+/g, " ")
      .replace(/\s+/g, " ");

  const normalizedRole = normalizeSectionStatus(
    localStorage.getItem("Role") ?? ""
  );

  const selectedParameterStatus = normalizeSectionStatus(
    selectedParameter?.status ?? "created"
  );

  const isAnalystRevisionStarted =
    normalizedRole === "analyst" &&
    selectedParameterStatus === "analysis revision started";

  const workflowPreparationLocked = Boolean(
    selectedParameter &&
      !isAnalystRevisionStarted &&
      [
        "analysis pending",
        "analysis completed",
        "analysis revision",
        "analysis revision started",
        "approved",
      ].includes(selectedParameterStatus)
  );

  // V1 rule: "Analysis Revision Started" is the only state that
  // overrides the normal analysis lock for the Analyst.
  const isPreparationLocked = Boolean(
    selectedParameter &&
      !isAnalystRevisionStarted &&
      (workflowPreparationLocked || preparationLockedPerParam[selectedParameter.id])
  );

  const canUnlockPreparation =
    (normalizedRole === "reviewer" &&
      selectedParameterStatus === "created") ||
    (normalizedRole === "analyst" &&
      isAnalystRevisionStarted);

  const canEditCalculations =
    (normalizedRole === "reviewer" &&
      selectedParameterStatus === "created") ||
    (normalizedRole === "analyst" &&
      (
        selectedParameterStatus === "analysis started" ||
        isAnalystRevisionStarted
      ));

  // Builds a blank parameter from an ERP sample row. Used both by the
  // manual Add Parameter flow and by the automatic assignment below.
  const createParameterFromSample = (parameter: SampleData): ParameterDetail => {
    const newParameter: ParameterDetail = {
      preparationCompletedBy: null,
      preparationCompletedAt: null,
      remarksByAnalyst: null,
      id: Math.floor(Math.random() * 1000000),
      paraCode: parameter.paraCode,
      parameterName: parameter.parameter,
      methodCode: parameter.methodCode,
      methodName: parameter.methodName,
      analyzedBy: null,
      approvedByReviewer: null,
      analyzedByName: null,
      approvedByReviewerName: null,
      analysisStartDate: null,
      analysisCompletionDate: null,
      analysisObservationDate: null,
      approvedAtReviewer: null,
      approvedByQAName: null,
      approvedByQA: null,
      approvedAtQA: null,
      remarksByReviewer: null,
      remarksByQA: null,
      submittedQaByName: null,
      submittedQaBy: null,
      status: "CREATED",
      additional_info: null,
      other_info: null,
      instruments: [],
      chemicals: [],
      standards: [],
      internalStandards: [],
      media: [],
      preparations: [],
      calculations: [],
      files: [],
    };

    return newParameter;
  };

  const handleAddParameter = (parameter: SampleData) => {
    // V1 rule: never add the same parameter twice.
    if (
      addedParameters.some(
        (added) => added.paraCode === parameter.paraCode
      )
    ) {
      return;
    }

    // V1 rule: create the parameter first, but do NOT add it to
    // addedParameters until an analyst has been selected.
    setPendingParameter(createParameterFromSample(parameter));
    setShowAnalystDialog(true);
  };

  // ============================================================
  // AUTOMATIC PARAMETERS + ANALYSTS (reviewer, empty worksheet)
  //
  // The ERP already knows which analyst owns each test
  // (TRN205.TRN2_ANALYSIST_NAME -> USERFILE). When a reviewer opens a
  // worksheet that has no parameters yet, every ERP parameter whose
  // analyst is also a user of this app is added automatically.
  // Parameters whose ERP analyst is missing or is not an app user are
  // skipped; the reviewer adds those with Add Parameter as before.
  // The result is only in the page until Save Draft is clicked.
  // ============================================================
  const autoAssignDoneRef = useRef(false);

  useEffect(() => {
    if (autoAssignDoneRef.current) return;
    if (isLoading || !worksheet) return;

    // TEMPORARY DEBUG - remove once auto-assign works.
    console.log("[auto-assign]", {
      role: normalizedRole,
      addedParameters: addedParameters.length,
      availableParameters: availableParameters.length,
      analysts: analysts.length,
      firstSample: availableParameters[0],
      firstAnalyst: analysts[0],
    });

    if (normalizedRole !== "reviewer") return;

    if (addedParameters.length > 0) {
      autoAssignDoneRef.current = true;
      return;
    }

    if (availableParameters.length === 0 || analysts.length === 0) return;

    autoAssignDoneRef.current = true;

    const norm = (value: unknown) => String(value ?? "").trim().toLowerCase();

    const findAppAnalyst = (sample: SampleData) => {
      const keys = [sample.analystLoginId, sample.analystUserId]
        .map(norm)
        .filter(Boolean);
      if (keys.length === 0) return null;

      return (
        analysts.find((a: any) =>
          keys.includes(norm(a.employeeId ?? a.empId ?? a.emp_id ?? a.id))
        ) ?? null
      );
    };

    const seen = new Set<string>();
    const autoParameters: ParameterDetail[] = [];
    let skipped = 0;

    availableParameters.forEach((sample) => {
      if (seen.has(sample.paraCode)) return;
      seen.add(sample.paraCode);

      const appAnalyst: any = findAppAnalyst(sample);
      if (!appAnalyst) {
        // No matching analyst: still add the parameter, without an
        // analyst. Submit for Analysis is blocked until one is chosen.
        skipped += 1;
        autoParameters.push(createParameterFromSample(sample));
        return;
      }

      autoParameters.push({
        ...createParameterFromSample(sample),
        analyzedBy: String(
          appAnalyst.employeeId ?? appAnalyst.empId ?? appAnalyst.emp_id ?? appAnalyst.id
        ),
        analyzedByName: String(
          appAnalyst.employeeName ??
            appAnalyst.empName ??
            appAnalyst.emp_name ??
            appAnalyst.name ??
            sample.analystName ??
            ""
        ),
        status: "CREATED",
      });
    });

    if (skipped > 0) {
      console.info(
        `Auto-assign: ${skipped} parameter(s) added without an analyst (no ERP analyst, or analyst is not an app user).`
      );
    }

    if (autoParameters.length > 0) {
      setAddedParameters(autoParameters);
      setExpandedParameterId(autoParameters[0].id);
    }
  }, [
    isLoading,
    worksheet,
    normalizedRole,
    addedParameters,
    availableParameters,
    analysts,
  ]);

  // V1 rule: the parameter is committed only after the analyst
  // selection is confirmed. Both employee ID and employee name
  // are stored on the parameter.
  const handleAnalystSelected = (
    employeeId: string,
    employeeName: string
  ) => {
    if (!pendingParameter) {
      return;
    }

    const parameter: ParameterDetail = {
      ...pendingParameter,
      analyzedBy: employeeId,
      analyzedByName: employeeName,
      status: "CREATED",
    };

    setAddedParameters((current) => [
      ...current,
      parameter,
    ]);

    setPendingParameter(null);
    setShowAnalystDialog(false);
  };

  const handleToggleParameter = (
    parameter: ParameterDetail
  ) => {
    setExpandedParameterId((current) =>
      current === parameter.id
        ? null
        : parameter.id
    );
  };

  const handleDeleteParameter = (
    parameter: ParameterDetail
  ) => {
    setAddedParameters((current) =>
      current.filter(
        (item) => item.id !== parameter.id
      )
    );

    setExpandedParameterId((current) =>
      current === parameter.id
        ? null
        : current
    );
  };


  // ============================================================
  // V1 reference-data section handlers
  // ============================================================

  const handleRemoveInstrument = (parameterId: number, instrumentId: string) => {
    setAddedInstruments((prev) => ({
      ...prev,
      [parameterId]: (prev[parameterId] || []).filter(
        (item) => item.instrumentId !== instrumentId
      ),
    }));
  };

  const handleAddInstrument = (instrument: WorksheetInstrument) => {
    const normalized: WorksheetInstrument = {
      ...instrument,
      calibrationDoneDate: instrument.calibrationDoneDate
        ? formatDate(instrument.calibrationDoneDate)
        : instrument.calibrationDoneDate,
      calibrationDueDate: instrument.calibrationDueDate
        ? formatDate(instrument.calibrationDueDate)
        : instrument.calibrationDueDate,
    };

    setAddedInstruments((prev) => ({
      ...prev,
      [instrument.parameterId]: [
        ...(prev[instrument.parameterId] || []),
        normalized,
      ],
    }));
    setShowInstrumentDropdown(false);
    setInstrumentSearch("");
  };

  const handleAddChemical = (chemical: WorksheetChemical) => {
    setAddedChemicals((prev) => ({
      ...prev,
      [chemical.parameterId]: [
        ...(prev[chemical.parameterId] || []),
        chemical,
      ],
    }));
    setShowChemicalDropdown(false);
    setChemicalSearch("");
  };

  const handleRemoveChemical = (parameterId: number, chemicalId: string) => {
    setAddedChemicals((prev) => ({
      ...prev,
      [parameterId]: (prev[parameterId] || []).filter(
        (item) => item.slno !== chemicalId
      ),
    }));
  };

  const handleAddStandard = (standard: WorksheetStandard) => {
    setAddedStandards((prev) => ({
      ...prev,
      [standard.parameterId]: [
        ...(prev[standard.parameterId] || []),
        standard,
      ],
    }));
    setShowStandardDropdown(false);
    setStandardSearch("");
  };

  const handleRemoveStandard = (parameterId: number, standardId: string) => {
    setAddedStandards((prev) => ({
      ...prev,
      [parameterId]: (prev[parameterId] || []).filter(
        (item) => item.serialNo !== standardId
      ),
    }));
  };

  const createNewBufferPreparation = (index: number): BufferPreparation => ({
    id: Math.floor(Math.random() * 1000000),
    label: `Buffer Preparation ${index + 1}`,
    steps: [
      {
        name: "Weighing/Measuring",
        value1: "",
        unit1: "g",
        logBookID: "",
        solventChemical: "",
      },
      { name: "PH", value1: "", unit1: "", logBookID: "" },
    ],
  });

  const handleAddBufferPreparation = (parameterId: number) => {
    setBufferPreparationPerParam((prev) => {
      const current = prev[parameterId] || [];
      return {
        ...prev,
        [parameterId]: [
          ...current,
          createNewBufferPreparation(current.length),
        ],
      };
    });
  };

  const handleRemoveBufferPreparation = (
    parameterId: number,
    bufferPrepId: number
  ) => {
    setBufferPreparationPerParam((prev) => ({
      ...prev,
      [parameterId]: (prev[parameterId] || [])
        .filter((item) => item.id !== bufferPrepId)
        .map((item, index) => ({
          ...item,
          label: `Buffer Preparation ${index + 1}`,
        })),
    }));
  };

  const handleBufferPreparationStepChange = (
    parameterId: number,
    bufferPrepId: number,
    stepName: string,
    field: "value1" | "unit1" | "logBookID" | "solventChemical",
    newValue: string
  ) => {
    setBufferPreparationPerParam((prev) => ({
      ...prev,
      [parameterId]: (prev[parameterId] || []).map((item) =>
        item.id !== bufferPrepId
          ? item
          : {
              ...item,
              steps: item.steps.map((step) =>
                step.name === stepName
                  ? { ...step, [field]: newValue }
                  : step
              ),
            }
      ),
    }));
  };

  const handleAddMobilePhase = (parameterId: number) => {
    setShowMobilePhaseDialog((prev) => ({ ...prev, [parameterId]: true }));
    setEditingMobilePhasePrepId(null);
  };

  const handleEditMobilePhase = (parameterId: number, id: string) => {
    setEditingMobilePhasePrepId(id);
    setShowMobilePhaseDialog((prev) => ({ ...prev, [parameterId]: true }));
  };

  const handleSaveMobilePhase = (
    parameterId: number,
    _label: string,
    content: string
  ) => {
    if (editingMobilePhasePrepId) {
      setMobilePhasePerParam((prev) => ({
        ...prev,
        [parameterId]: (prev[parameterId] || []).map((item) =>
          item.id === editingMobilePhasePrepId ? { ...item, content } : item
        ),
      }));
    } else {
      setMobilePhasePerParam((prev) => {
        const current = prev[parameterId] || [];
        return {
          ...prev,
          [parameterId]: [
            ...current,
            {
              id: String(Date.now()),
              label: `Mobile Phase Preparation ${current.length + 1}`,
              content,
            },
          ],
        };
      });
    }

    setShowMobilePhaseDialog((prev) => ({ ...prev, [parameterId]: false }));
    setEditingMobilePhasePrepId(null);
  };

  const handleRemoveMobilePhase = (parameterId: number, id: string) => {
    setMobilePhasePerParam((prev) => ({
      ...prev,
      [parameterId]: (prev[parameterId] || [])
        .filter((item) => item.id !== id)
        .map((item, index) => ({
          ...item,
          label: `Mobile Phase Preparation ${index + 1}`,
        })),
    }));
  };

  const handleAddDiluentPreparation = (parameterId: number) => {
    setShowDiluentPrepDialog((prev) => ({ ...prev, [parameterId]: true }));
    setEditingDiluentPrepId(null);
  };

  const handleEditDiluentPreparation = (parameterId: number, id: string) => {
    setEditingDiluentPrepId(id);
    setShowDiluentPrepDialog((prev) => ({ ...prev, [parameterId]: true }));
  };

  const handleSaveDiluentPreparation = (
    parameterId: number,
    _label: string,
    content: string
  ) => {
    if (editingDiluentPrepId) {
      setDiluentPreparationsPerParam((prev) => ({
        ...prev,
        [parameterId]: (prev[parameterId] || []).map((item) =>
          item.id === editingDiluentPrepId ? { ...item, content } : item
        ),
      }));
    } else {
      setDiluentPreparationsPerParam((prev) => {
        const current = prev[parameterId] || [];
        return {
          ...prev,
          [parameterId]: [
            ...current,
            {
              id: String(Date.now()),
              label: `Diluent Preparation ${current.length + 1}`,
              content,
            },
          ],
        };
      });
    }

    setShowDiluentPrepDialog((prev) => ({ ...prev, [parameterId]: false }));
    setEditingDiluentPrepId(null);
  };

  const handleRemoveDiluentPreparation = (parameterId: number, id: string) => {
    setDiluentPreparationsPerParam((prev) => ({
      ...prev,
      [parameterId]: (prev[parameterId] || [])
        .filter((item) => item.id !== id)
        .map((item, index) => ({
          ...item,
          label: `Diluent Preparation ${index + 1}`,
        })),
    }));
  };

  const handleImportFromWorksheet = (
    parameterId: number,
    data: {
      instruments: WorksheetInstrument[];
      chemicals: WorksheetChemical[];
      standards: WorksheetStandard[];
    }
  ) => {
    if (!parameterId) return;

    setAddedInstruments((prev) => {
      const existing = new Set(
        (prev[parameterId] || []).map((item) => item.instrumentId)
      );
      return {
        ...prev,
        [parameterId]: [
          ...(prev[parameterId] || []),
          ...data.instruments.filter((item) => !existing.has(item.instrumentId)),
        ],
      };
    });

    setAddedChemicals((prev) => {
      const existing = new Set(
        (prev[parameterId] || []).map((item) => item.slno)
      );
      return {
        ...prev,
        [parameterId]: [
          ...(prev[parameterId] || []),
          ...data.chemicals.filter((item) => !existing.has(item.slno)),
        ],
      };
    });

    setAddedStandards((prev) => {
      const existing = new Set(
        (prev[parameterId] || []).map((item) => item.serialNo)
      );
      return {
        ...prev,
        [parameterId]: [
          ...(prev[parameterId] || []),
          ...data.standards.filter((item) => !existing.has(item.serialNo)),
        ],
      };
    });
  };


  // ============================================================
  // V1 REFERENCE-DATA / SECTION HANDLERS
  // ============================================================

  // ============================================================
  // V1 WORKSHEET INFORMATION
  // ============================================================

  const sampleParticulars =
    sampleName || "—";

  const testsRequired =
    addedParameters
      .map((parameter: any) => {
        return (
          parameter?.parameterName ||
          parameter?.name ||
          parameter?.parameter ||
          parameter?.parameterCode ||
          ""
        );
      })
      .filter(
        (value: string) =>
          String(value).trim().length > 0
      )
      .join(", ") || "—";

  const methodsRequired =
    addedParameters
      .map((parameter: any) => {
        return (
          parameter?.method ||
          parameter?.methodName ||
          parameter?.methodCode ||
          ""
        );
      })
      .filter(
        (value: string) =>
          String(value).trim().length > 0
      )
      .join(", ") || "No methods";

  // ============================================================
  // ACTIONS
  // ============================================================

  const handleBack = () => {
    window.history.back();
  };

  /*
   * V1-compatible Save Draft.
   *
   * IMPORTANT: WorksheetDetails owns several parameter-local state
   * collections. Save must merge ALL of them into the single parameter
   * payload before calling the existing worksheet API.
   */
  const [isSavingDraft, setIsSavingDraft] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [draftToast, setDraftToast] = useState<string | null>(null);

  const handleSaveDraft = async () => {
    if (!worksheet || !displayWorksheetId || isSavingDraft) return;

    setIsSavingDraft(true);
    setDraftToast(null);
    setSaveSuccess(false);

    try {
      const currentParameterId = expandedParameterId;

      let parameters = addedParameters.map((parameter: any) => {
        const parameterId = parameter.id as number;

        const parameterFiles = (
          filesPerParam[parameterId]?.[PARAM_LEVEL_KEY] ?? []
        )
          .map((file: any) =>
            toFilePayload(file, {
              parameterId,
              preparationType: "parameter_file",
              label: "Other Files",
            })
          )
          .filter((file: PersistedFilePayload | null): file is PersistedFilePayload => file !== null);

        const existingPreparations = Array.isArray(parameter.preparations)
          ? parameter.preparations
          : [];

        // Rebuild these V1 categories from their dedicated V2 state.
        // This prevents duplicates and guarantees edits/deletes are saved.
        const nonBufferPreparations = existingPreparations.filter(
          (item: any) =>
            String(item?.preparationCategory ?? "").toLowerCase() !== "buffer"
        );
        const nonMobilePreparations = nonBufferPreparations.filter(
          (item: any) =>
            String(item?.preparationCategory ?? "").toLowerCase() !== "mobile_phase"
        );
        const nonDiluentPreparations = nonMobilePreparations.filter(
          (item: any) =>
            String(item?.preparationCategory ?? "").toLowerCase() !== "diluent"
        );
        const nonSystemPreparations = nonDiluentPreparations.filter(
          (item: any) =>
            String(item?.preparationCategory ?? "").toLowerCase() !==
            "system_suitability"
        );

        const sectionPreparations: any[] = [];

        (bufferPreparationPerParam[parameterId] ?? []).forEach(
          (buffer: any) => {
            sectionPreparations.push({
              id: typeof buffer?.id === "number" ? buffer.id : undefined,
              label: buffer?.label,
              preparationCategory: "buffer",
              preparationType: null,
              assignedStandardId: null,
              steps: JSON.stringify(buffer?.steps ?? []),
              content: null,
            });
          }
        );

        (mobilePhasePerParam[parameterId] ?? []).forEach(
          (mobile: any) => {
            sectionPreparations.push({
              id: mobile?.id,
              label: mobile?.label,
              preparationCategory: "mobile_phase",
              preparationType: null,
              assignedStandardId: null,
              steps: null,
              content: mobile?.content ?? "",
            });
          }
        );

        (diluentPreparationsPerParam[parameterId] ?? []).forEach(
          (diluent: any) => {
            sectionPreparations.push({
              id: diluent?.id,
              label: diluent?.label,
              preparationCategory: "diluent",
              preparationType: null,
              assignedStandardId: null,
              steps: null,
              content: diluent?.content ?? "",
            });
          }
        );

        (systemSuitabilityPerParam[parameterId] ?? []).forEach(
          (suitability: SystemSuitability) => {
            sectionPreparations.push({
              id: suitability.id,
              label: suitability.label,
              preparationCategory: "system_suitability",
              preparationType: null,
              assignedStandardId: null,
              steps: JSON.stringify(suitability.steps ?? []),
              content: null,
            });
          }
        );

        return {
          ...parameter,
          instruments:
            addedInstruments[parameterId] ?? parameter.instruments ?? [],
          chemicals:
            addedChemicals[parameterId] ?? parameter.chemicals ?? [],
          standards:
            addedStandards[parameterId] ?? parameter.standards ?? [],
          internalStandards: parameter.internalStandards ?? [],
          media: parameter.media ?? [],

          additional_info:
            additionalInfoPerParam[parameterId] ??
            parameter.additional_info ??
            parameter.additionalInfo ??
            null,
          additionalInfo:
            additionalInfoPerParam[parameterId] ??
            parameter.additionalInfo ??
            parameter.additional_info ??
            null,
          other_info:
            parameter.other_info ??
            parameter.otherInfo ??
            null,
          showAdditionalInfo:
            showAdditionalInfo[parameterId] ??
            Boolean(
              parameter.showAdditionalInfo ??
              parameter.show_additional_info ??
              String(
                additionalInfoPerParam[parameterId] ??
                parameter.additional_info ??
                ""
              ).trim()
            ),
          showSystemSuitability:
            showSystemSuitability[parameterId] ??
            (systemSuitabilityPerParam[parameterId] ?? []).length > 0,

          preparations: [
            ...nonSystemPreparations,
            ...sectionPreparations,
          ],

          // Always rebuild parameter-level files from V2 state.
          // This also persists deleting the last parameter file.
          files: [
            ...((parameter.files ?? []) as any[]).filter(
              (file: any) =>
                String(file?.preparationType ?? "").toLowerCase() !==
                "parameter_file"
            ),
            ...parameterFiles,
          ],
        };
      });

      // ============================================================
      // CURRENT PREPARATION ENGINE MODULES
      // ============================================================
      // PreparationEngine is lab-neutral. Each lab module declares the
      // existing backend preparation/calculation types it owns, so the
      // worksheet layer can persist every module without hard-coding LOD,
      // ICP-MS, or another preparation here.
      if (currentParameterId !== null && preparationEngineRef.current) {
        const preparationDraft = preparationEngineRef.current.collectDraft();
        const rawModules = (preparationDraft?.modules ?? {}) as Record<string, any>;

        const normalizeType = (value: unknown) =>
          String(value ?? "").trim().toLowerCase().replace(/[^a-z0-9]/g, "");

        for (const definition of activePreparationRegistry) {
          const rawModule = rawModules[definition.id];
          const isActive = preparationDraft.activeGroups.includes(definition.id);

          const preparationType = normalizeType(definition.preparationType);
          const calculationType = normalizeType(definition.calculationType);

          if (!preparationType && !calculationType) continue;

          // A removed preparation group must also remove its persisted data.
          // This is important because the engine only returns currently active
          // modules in collectDraft().
          if (!isActive) {
            parameters = parameters.map((parameter: any) => {
              if (parameter.id !== currentParameterId) return parameter;

              return {
                ...parameter,
                preparations: preparationType
                  ? (Array.isArray(parameter.preparations)
                      ? parameter.preparations.filter(
                          (item: any) =>
                            normalizeType(item?.preparationType) !== preparationType
                        )
                      : [])
                  : parameter.preparations ?? [],
                files: preparationType
                  ? (Array.isArray(parameter.files)
                      ? parameter.files.filter(
                          (item: any) =>
                            normalizeType(item?.preparationType) !== preparationType
                        )
                      : [])
                  : parameter.files ?? [],
                calculations: calculationType
                  ? (Array.isArray(parameter.calculations)
                      ? parameter.calculations.filter(
                          (item: any) =>
                            normalizeType(item?.calculationType) !== calculationType
                        )
                      : [])
                  : parameter.calculations ?? [],
              };
            });
            continue;
          }

          if (!rawModule) continue;

          // Older module implementations returned an envelope:
          // { activeGroups, modules: { [id]: data } }. New modules may
          // return the data object directly. Support both during migration.
          const moduleData =
            rawModule?.modules?.[definition.id] ??
            rawModule?.modules?.[definition.id.split(".").pop() ?? ""] ??
            rawModule;

          if (!moduleData || typeof moduleData !== "object") continue;

          const samplePreparations = Array.isArray(moduleData.samplePreparations)
            ? moduleData.samplePreparations
            : [];
          const moduleFiles = Array.isArray(moduleData.files)
            ? moduleData.files
            : [];
          const moduleCalculations = Array.isArray(moduleData.calculations)
            ? moduleData.calculations
            : [];

          if (
            samplePreparations.length === 0 &&
            moduleFiles.length === 0 &&
            moduleCalculations.length === 0 &&
            !moduleData.completed &&
            !moduleData.completedAt
          ) {
            continue;
          }

          parameters = parameters.map((parameter: any) => {
            if (parameter.id !== currentParameterId) return parameter;

            const existingPreparations = Array.isArray(parameter.preparations)
              ? parameter.preparations
              : [];
            const existingFiles = Array.isArray(parameter.files)
              ? parameter.files
              : [];
            const existingCalculations = Array.isArray(parameter.calculations)
              ? parameter.calculations
              : [];

            const mappedPreparations = samplePreparations.map((sample: any) => ({
              label: sample?.label,
              preparationCategory: "sample",
              preparationType: preparationType || null,
              assignedStandardId: null,
              steps: JSON.stringify(sample?.stages ?? sample?.steps ?? []),
              content: null,
              isPreparationCompleted: Boolean(moduleData.completed),
              completedAt: moduleData.completedAt ?? null,
            }));

            const mappedFiles = moduleFiles
              .map((file: any) =>
                toFilePayload(file, {
                  id: typeof file?.id === "number" ? file.id : 0,
                  parameterId: currentParameterId,
                  preparationType: preparationType || definition.id,
                  label: `${definition.title} Files`,
                  fileName: file?.name ?? file?.fileName ?? "",
                })
              )
              .filter(
                (file: PersistedFilePayload | null): file is PersistedFilePayload =>
                  file !== null
              );

            const mappedCalculations = moduleCalculations.map((calculation: any) => ({
              label: calculation?.label,
              calculationType: calculationType || preparationType || definition.id,
              data: calculation,
            }));

            const filteredPreparations = preparationType
              ? existingPreparations.filter(
                  (item: any) =>
                    normalizeType(item?.preparationType) !== preparationType
                )
              : existingPreparations;

            const filteredFiles = preparationType
              ? existingFiles.filter(
                  (item: any) =>
                    normalizeType(item?.preparationType) !== preparationType
                )
              : existingFiles;

            const filteredCalculations = calculationType
              ? existingCalculations.filter(
                  (item: any) =>
                    normalizeType(item?.calculationType) !== calculationType
                )
              : existingCalculations;

            return {
              ...parameter,
              preparations: [...filteredPreparations, ...mappedPreparations],
              files: [...filteredFiles, ...mappedFiles],
              calculations: [...filteredCalculations, ...mappedCalculations],
              preparationCompletedAt:
                moduleData.completed
                  ? moduleData.completedAt ?? parameter.preparationCompletedAt ?? null
                  : null,
            };
          });
        }
      }

      // Keep the payload strictly compatible with WorksheetRequest.
      // Some WorksheetDetail variants expose natureOfSample/dueDate as
      // unknown-ish values, while WorksheetRequest expects strings.
      const natureOfSample =
        typeof worksheet.sample?.natureOfSample === "string"
          ? worksheet.sample.natureOfSample
          : undefined;

      const dueDate =
        typeof worksheet.sample?.dueDate === "string"
          ? worksheet.sample.dueDate
          : undefined;

      const payload = {
        role: localStorage.getItem("Role") ?? "",
        worksheetId: displayWorksheetId,
        registrationInfo: {
          registrationNo:
            typeof worksheet.sample?.registrationNo === "string"
              ? worksheet.sample.registrationNo
              : "",
          sampleName:
            typeof worksheet.sample?.sampleName === "string"
              ? worksheet.sample.sampleName
              : "",
          sampleCode:
            typeof worksheet.sample?.sampleCode === "string"
              ? worksheet.sample.sampleCode
              : "",
          sampleQuantity: Number(worksheet.sample?.sampleQuantity ?? 0),
          natureOfSample,
          numberOfParameters: parameters.length,
          dueDate,
          lab:
            typeof worksheet.sample?.lab === "string"
              ? worksheet.sample.lab
              : displayLab,
        },
        documentInfo: {
          status:
            typeof worksheet.sample?.status === "string"
              ? worksheet.sample.status
              : "Draft",
        },
        parameters,
      };

      const response = await worksheetService.update(
        displayWorksheetId,
        payload
      );

      if (!response?.worksheetId && response !== undefined) {
        // Some deployments return an empty 204-like body. A successful
        // HTTP response is still treated as success by worksheetService.
      }

      // Refresh only the worksheet container. The local parameter state is
      // deliberately preserved so the just-entered UI does not disappear
      // while the backend response is being normalized.
      const refreshed = await worksheetService.getById(displayWorksheetId, {
        employeeId: localStorage.getItem("EmployeeId") ?? "",
        role: localStorage.getItem("Role") ?? "",
      });
      if (refreshed) {
        setWorksheet(refreshed);
        // Keep the page's copy of the saved child data in sync with the database.
        // Without this, the screen re-reads the copy taken at page load and
        // overwrites what was just saved (and the next Save Draft would send it back).
        const freshById = new Map(((refreshed as any).parameters ?? []).map((p: any) => [p.id, p]));
        setAddedParameters((current) =>
          current.map((p: any) => {
            const fresh: any = freshById.get(p.id);
            return fresh
              ? {
                  ...p,
                  preparations: fresh.preparations ?? p.preparations,
                  calculations: fresh.calculations ?? p.calculations,
                  files: fresh.files ?? p.files,
                }
              : p;
          })
        );
      }

      setSaveSuccess(true);
      setDraftToast(`Draft saved successfully: ${displayWorksheetId}`);
    } catch (error: any) {
      console.error("Save draft error:", error);
      setSaveSuccess(false);
      setDraftToast(
        error?.message ?? "Failed to save worksheet."
      );
    } finally {
      setIsSavingDraft(false);
    }
  };

  // ============================================================
  // V1 WORKFLOW ACTIONS
  // ============================================================

  const getEmployeeId = () => localStorage.getItem("EmployeeId") ?? "";
  const getRole = () => localStorage.getItem("Role") ?? "";

  const handleInitiateUnlock = (parameter: ParameterDetail) => {
    if (normalizedRole !== "reviewer") return;
    setParameterForApproval(parameter);
    // Reuse the exact V1-style action dialog for unlock confirmation.
    setShowRevisionDialog(false);
    setShowStartAnalysisDialog(false);
    setShowCompleteAnalysisDialog(false);
    setWorkflowUnlockTarget(parameter);
    setShowUnlockDialog(true);
  };

  const [workflowUnlockTarget, setWorkflowUnlockTarget] = useState<ParameterDetail | null>(null);
  const [showUnlockDialog, setShowUnlockDialog] = useState(false);
  const [isUnlocking, setIsUnlocking] = useState(false);

  const handleConfirmUnlock = async () => {
    if (!workflowUnlockTarget) return;
    setIsUnlocking(true);
    try {
      const updated = { ...workflowUnlockTarget, status: "created" };
      const response = await worksheetService.updateParameter(workflowUnlockTarget.id, updated);
      if (!response?.parameterId) throw new Error("Failed to unlock parameter");
      setAddedParameters(prev => prev.map(p => p.id === workflowUnlockTarget.id ? updated : p));
      setParameterStatusPerParam(prev => ({ ...prev, [workflowUnlockTarget.id]: "created" }));
      setPreparationLockedPerParam(prev => ({ ...prev, [workflowUnlockTarget.id]: false }));
      setWorksheet(prev => prev ? { ...prev, sample: { ...prev.sample, status: "Draft" } } : prev);
      await worksheetService.insertWorksheetLog({ worksheetId: displayWorksheetId, parameterId: workflowUnlockTarget.id, action: "Parameter Unlocked", remarks: `Parameter ${workflowUnlockTarget.parameterName} unlocked and worksheet returned to Draft`, employeeId: getEmployeeId(), role: getRole() });
      showWorkflowToast("Parameter unlocked successfully!");
      setShowUnlockDialog(false);
      setWorkflowUnlockTarget(null);
    } catch (error: any) {
      showWorkflowToast(`Error unlocking parameter: ${error?.message || error}`, "error");
    } finally { setIsUnlocking(false); }
  };

  const handleStartRevision = async (parameter: ParameterDetail) => {
    if (normalizedRole !== "analyst") return;
    const parameterId = parameter.id;
    const revisionStartDate = new Date().toISOString();
    setRevisionStartedParams(prev => { const next = new Set(prev); next.add(parameterId); return next; });
    const optimistic = { ...parameter, status: "Analysis Revision Started", revisionStartDate };
    setAddedParameters(prev => prev.map(p => p.id === parameterId ? optimistic : p));
    setParameterStatusPerParam(prev => ({ ...prev, [parameterId]: "Analysis Revision Started" }));
    setPreparationLockedPerParam(prev => ({ ...prev, [parameterId]: false }));
    try {
      const response = await worksheetService.updateParameter(parameterId, optimistic);
      if (!response?.parameterId) throw new Error("Failed to start revision.");
      await worksheetService.insertWorksheetLog({ worksheetId: displayWorksheetId, parameterId, action: "Revision Started", remarks: "Analyst started revision — parameter unlocked for editing", employeeId: getEmployeeId(), role: getRole() });
      showWorkflowToast("Revision started. Parameter is now unlocked for editing.");
    } catch (error: any) {
      setRevisionStartedParams(prev => { const next = new Set(prev); next.delete(parameterId); return next; });
      setAddedParameters(prev => prev.map(p => p.id === parameterId ? { ...p, status: "Analysis Revision" } : p));
      setParameterStatusPerParam(prev => ({ ...prev, [parameterId]: "Analysis Revision" }));
      setPreparationLockedPerParam(prev => ({ ...prev, [parameterId]: true }));
      showWorkflowToast(`Failed to start revision: ${error?.message || error}`, "error");
    }
  };

  const handleStartAnalysis = (parameter: ParameterDetail) => {
    if (normalizedRole !== "analyst") return;
    if (!["analysis pending", "analysis revision started"].includes(selectedParameterStatus) &&
        !revisionStartedParams.has(parameter.id)) return;
    setParameterForAnalysis(parameter);
    setShowStartAnalysisDialog(true);
  };

  const handleConfirmStartAnalysis = async () => {
    if (!parameterForAnalysis) return;
    setIsStartingAnalysis(true);
    try {
      const analysisStartDate = new Date().toISOString();
      const updated = { ...parameterForAnalysis, status: "Analysis Started", analyzedBy: parameterForAnalysis.analyzedBy ?? getEmployeeId(), analysisStartDate };
      const response = await worksheetService.updateParameter(parameterForAnalysis.id, updated);
      if (!response?.parameterId) throw new Error("Failed to start analysis");
      setAddedParameters(prev => prev.map(p => p.id === updated.id ? updated : p));
      setParameterStatusPerParam(prev => ({ ...prev, [updated.id]: "Analysis Started" }));
      setPreparationLockedPerParam(prev => ({ ...prev, [updated.id]: false }));
      await worksheetService.insertWorksheetLog({ worksheetId: displayWorksheetId, parameterId: updated.id, action: "Analysis Started", remarks: `Analysis started for parameter "${updated.parameterName}"`, employeeId: getEmployeeId(), role: getRole() });
      showWorkflowToast("Analysis started successfully! You can now proceed with the analysis.");
      setShowStartAnalysisDialog(false); setParameterForAnalysis(null);
    } catch (error: any) { showWorkflowToast(`Error starting analysis: ${error?.message || error}`, "error"); }
    finally { setIsStartingAnalysis(false); }
  };

  const handleCompleteAnalysis = (parameter: ParameterDetail) => {
    if (normalizedRole !== "analyst") return;
    if (!["analysis started", "analysis revision started"].includes(normalizeStatus(parameter.status)) && !revisionStartedParams.has(parameter.id)) return;
    setParameterForAnalysis(parameter);
    setShowCompleteAnalysisDialog(true);
  };

  const handleConfirmCompleteAnalysis = async (comment: string) => {
    if (!parameterForAnalysis) return;
    setIsCompletingAnalysis(true);
    try {
      const previous = normalizeStatus(parameterForAnalysis.status);
      const wasRevision = previous === "analysis revision started" || previous === "analysis revision" || revisionStartedParams.has(parameterForAnalysis.id);
      const completionDate = new Date().toISOString();
      const updated = { ...parameterForAnalysis, status: "Analysis Completed", analysisCompletionDate: completionDate, ...(wasRevision ? { revisionCompletedDate: completionDate } : {}), remarksByAnalyst: comment || null };
      const response = await worksheetService.updateParameter(parameterForAnalysis.id, updated);
      if (!response?.parameterId) throw new Error("Failed to complete analysis");
      setAddedParameters(prev => prev.map(p => p.id === updated.id ? updated : p));
      setParameterStatusPerParam(prev => ({ ...prev, [updated.id]: "Analysis Completed" }));
      setRemarksByAnalystPerParam(prev => ({ ...prev, [updated.id]: comment || "" }));
      setPreparationLockedPerParam(prev => ({ ...prev, [updated.id]: true }));
      if (wasRevision) setRevisionStartedParams(prev => { const n = new Set(prev); n.delete(updated.id); return n; });
      await worksheetService.insertWorksheetLog({ worksheetId: displayWorksheetId, parameterId: updated.id, action: wasRevision ? "Analysis Completed After Revision" : "Analysis Completed", remarks: comment || (wasRevision ? "Analysis completed after revision" : "Analysis completed"), employeeId: getEmployeeId(), role: getRole() });
      showWorkflowToast(wasRevision ? "Revision completed successfully! Resubmitted to Reviewer." : "Analysis completed successfully! Submitted for Reviewer approval.");
      setShowCompleteAnalysisDialog(false); setParameterForAnalysis(null);
    } catch (error: any) { showWorkflowToast(`Error completing analysis: ${error?.message || error}`, "error"); }
    finally { setIsCompletingAnalysis(false); }
  };

  const handleApprove = (parameter: ParameterDetail) => { if (normalizedRole !== "reviewer") return; setParameterForApproval(parameter); setShowApproveDialog(true); };
  const handleRequestRevision = (parameter: ParameterDetail) => { if (normalizedRole !== "reviewer") return; setParameterForApproval(parameter); setShowRevisionDialog(true); };
  const handleQARequestRevision = (parameter: ParameterDetail) => { if (normalizedRole !== "qa") return; setParameterForApproval(parameter); setShowQARevisionDialog(true); };

  const handleConfirmApprove = async (remarks: string) => {
    if (!parameterForApproval) return;
    setIsApproving(true);
    try {
      const updated = { ...parameterForApproval, status: "Approved", approvedByReviewer: getEmployeeId(), approvedAtReviewer: new Date().toISOString(), remarksByReviewer: remarks || null };
      const response = await worksheetService.updateParameter(parameterForApproval.id, updated);
      if (!response?.parameterId) throw new Error("Failed to approve parameter");
      setAddedParameters(prev => prev.map(p => p.id === updated.id ? updated : p));
      setParameterStatusPerParam(prev => ({ ...prev, [updated.id]: "Approved" }));
      setRemarksByReviewerPerParam(prev => ({ ...prev, [updated.id]: remarks || null }));
      setPreparationLockedPerParam(prev => ({ ...prev, [updated.id]: true }));
      await worksheetService.insertWorksheetLog({ worksheetId: displayWorksheetId, parameterId: updated.id, action: "Parameter Approved", remarks: remarks || "Parameter approved by Reviewer", employeeId: getEmployeeId(), role: getRole() });
      showWorkflowToast("Parameter approved successfully!");
      setShowApproveDialog(false); setParameterForApproval(null);
    } catch (error: any) { showWorkflowToast(`Error approving parameter: ${error?.message || error}`, "error"); }
    finally { setIsApproving(false); }
  };

  const handleConfirmRevision = async (comments: string) => {
    if (!parameterForApproval) return;
    setIsRequestingRevision(true);
    try {
      const updated = { ...parameterForApproval, status: "Analysis Revision", revisionComments: comments, remarksByReviewer: comments, analysisCompletionDate: new Date().toISOString() };
      const response = await worksheetService.updateParameter(parameterForApproval.id, updated);
      if (!response?.parameterId) throw new Error("Failed to request revision");
      setAddedParameters(prev => prev.map(p => p.id === updated.id ? updated : p));
      setParameterStatusPerParam(prev => ({ ...prev, [updated.id]: "Analysis Revision" }));
      setRemarksByReviewerPerParam(prev => ({ ...prev, [updated.id]: comments }));
      setPreparationLockedPerParam(prev => ({ ...prev, [updated.id]: true }));
      await worksheetService.insertWorksheetLog({ worksheetId: displayWorksheetId, parameterId: updated.id, action: "Analysis Revision Requested", remarks: comments || "Revision requested by Reviewer", employeeId: getEmployeeId(), role: getRole() });
      showWorkflowToast("Revision requested successfully!");
      setShowRevisionDialog(false); setParameterForApproval(null);
    } catch (error: any) { showWorkflowToast(`Error requesting revision: ${error?.message || error}`, "error"); }
    finally { setIsRequestingRevision(false); }
  };

  const handleConfirmQARevision = async (comments: string) => {
    if (!parameterForApproval) return;
    setIsQARequestingRevision(true);
    try {
      const updated = { ...parameterForApproval, status: "Analysis Revision", remarksByQA: comments || null };
      const response = await worksheetService.updateParameter(parameterForApproval.id, updated);
      if (!response?.parameterId) throw new Error("Failed to request QA revision");
      setAddedParameters(prev => prev.map(p => p.id === updated.id ? updated : p));
      setParameterStatusPerParam(prev => ({ ...prev, [updated.id]: "Analysis Revision" }));
      setRemarksQAPerParam(prev => ({ ...prev, [updated.id]: comments || null }));
      setPreparationLockedPerParam(prev => ({ ...prev, [updated.id]: true }));
      await worksheetService.insertWorksheetLog({ worksheetId: displayWorksheetId, parameterId: updated.id, action: "QA Revision Requested", remarks: comments || "Revision requested by QA", employeeId: getEmployeeId(), role: getRole() });
      showWorkflowToast("Revision requested by QA successfully!");
      setShowQARevisionDialog(false); setParameterForApproval(null);
    } catch (error: any) { showWorkflowToast(`Error requesting QA revision: ${error?.message || error}`, "error"); }
    finally { setIsQARequestingRevision(false); }
  };

  const buildWorkflowPayload = (parameters: ParameterDetail[], status: string) => ({
    role: getRole(), worksheetId: displayWorksheetId,
    registrationInfo: {
      registrationNo: registrationNo,
      sampleName,
      sampleCode: String((sample as any)?.sampleCode ?? ""),
      sampleQuantity: Number((sample as any)?.sampleQuantity ?? 0),
      natureOfSample: String((sample as any)?.natureOfSample ?? ""),
      numberOfParameters: parameters.length,
      dueDate: dueDate === "—" ? undefined : dueDate,
      lab: displayLab,
    },
    documentInfo: { status },
    parameters,
  });

  const openSubmitForAnalysis = () => {
    if (normalizedRole !== "reviewer" || !showSubmitForAnalysis) return;
    setShowSubmitDialog(true);
  };

  const openSubmitForQA = () => {
    if (normalizedRole !== "reviewer" || !showSubmitForQA) return;
    setShowSubmitForQADialog(true);
  };

  const openApproveWorksheet = () => {
    if (normalizedRole !== "qa" || !showApproveWorksheet) return;
    setShowApproveWorksheetDialog(true);
  };

  const handleSubmitForAnalysis = async () => {
    if (normalizedRole !== "reviewer") return;
    const created = addedParameters.filter(p => normalizeStatus(p.status) === "created");
    if (!created.length) { showWorkflowToast("No parameters with 'created' status to submit", "error"); return; }
    const withoutAnalyst = created.filter(p => !p.analyzedBy);
    if (withoutAnalyst.length) {
      showWorkflowToast(
        `Assign an analyst first. Delete and re-add with Add Parameter: ${withoutAnalyst.map(p => p.parameterName).join(", ")}`,
        "error"
      );
      return;
    }
    setIsSubmitting(true);
    try {
      if (normalizedWorksheetStatus === "draft") {
        // Save current V2 data first so LOD/preparation changes are not lost.
        await handleSaveDraft();
        const refreshed = await worksheetService.getById(displayWorksheetId, { employeeId: getEmployeeId(), role: getRole() });
        const sourceParams = ((refreshed?.parameters ?? []) as ParameterDetail[]);
        const merged = sourceParams.map((p: any) => created.some(c => c.id === p.id) ? { ...p, status: "Analysis Pending" } : p);
        const response = await worksheetService.update(displayWorksheetId, buildWorkflowPayload(merged, "Submitted For Analysis"));
        if (!response?.worksheetId) throw new Error("Failed to submit worksheet for analysis");
        setWorksheet(prev => prev ? { ...prev, sample: { ...prev.sample, status: "Submitted For Analysis" } } : prev);
      } else {
        for (const parameter of created) {
          const response = await worksheetService.updateParameter(parameter.id, { ...parameter, status: "Analysis Pending" });
          if (!response?.parameterId) throw new Error(`Failed to update parameter ${parameter.parameterName}`);
        }
      }
      setAddedParameters(prev => prev.map(p => created.some(c => c.id === p.id) ? { ...p, status: "Analysis Pending" } : p));
      setParameterStatusPerParam(prev => { const n={...prev}; created.forEach(p=>n[p.id]="Analysis Pending"); return n; });
      setPreparationLockedPerParam(prev => { const n={...prev}; created.forEach(p=>n[p.id]=true); return n; });
      await worksheetService.insertWorksheetLog({ worksheetId: displayWorksheetId, action: "Submitted For Analysis", remarks: "Worksheet submitted for analysis", employeeId: getEmployeeId(), role: getRole() });
      showWorkflowToast("Worksheet submitted for analysis successfully!");
      setShowSubmitDialog(false);
    } catch (error: any) { showWorkflowToast(`Failed to submit: ${error?.message || error}`, "error"); }
    finally { setIsSubmitting(false); }
  };

  const handleSubmitForQA = async () => {
    if (normalizedRole !== "reviewer" || !areAllParametersApproved) return;
    setIsSubmittingForQA(true);
    try {
      const response = await worksheetService.update(displayWorksheetId, buildWorkflowPayload(addedParameters, "Submitted For QA Review"));
      if (!response?.worksheetId) throw new Error("Failed to submit worksheet for QA Review");
      const now = new Date().toISOString();
      setWorksheet(prev => prev ? { ...prev, sample: { ...prev.sample, status: "Submitted For QA Review", submittedQaBy: getEmployeeId(), submittedQaAt: now } } : prev);
      await worksheetService.insertWorksheetLog({ worksheetId: displayWorksheetId, action: "Submitted For QA Review", remarks: "Worksheet submitted for QA review", employeeId: getEmployeeId(), role: getRole() });
      showWorkflowToast("Worksheet submitted for QA Review successfully!"); setShowSubmitForQADialog(false);
    } catch (error: any) { showWorkflowToast(`Error: ${error?.message || error}`, "error"); }
    finally { setIsSubmittingForQA(false); }
  };

  const handleApproveWorksheet = async (approvalDateTime?: string) => {
    if (normalizedRole !== "qa" || normalizedWorksheetStatus !== "submitted for qa review" || !areAllParametersApproved) return;
    setIsApprovingWorksheet(true);
    try {
      const now = approvalDateTime ? new Date(approvalDateTime).toISOString() : new Date().toISOString();
      const approvedParams = addedParameters.map(p => ({ ...p, status: "Approved", approvedByQA: getEmployeeId(), approvedAtQA: now }));
      const response = await worksheetService.update(displayWorksheetId, { ...buildWorkflowPayload(approvedParams, "Approved"), documentInfo: { status: "Approved", approvedAt: now } });
      if (!response?.worksheetId) throw new Error("Failed to approve worksheet");
      setAddedParameters(approvedParams); setParameterStatusPerParam(Object.fromEntries(approvedParams.map(p=>[p.id,"Approved"])));
      setPreparationLockedPerParam(Object.fromEntries(approvedParams.map(p=>[p.id,true])));
      setWorksheet(prev => prev ? { ...prev, sample: { ...prev.sample, status: "Approved", approvedBy: getEmployeeId(), approvedAt: now } } : prev);
      await worksheetService.insertWorksheetLog({ worksheetId: displayWorksheetId, action: "Worksheet Approved by QA", remarks: "Worksheet fully approved by QA", employeeId: getEmployeeId(), role: getRole() });
      showWorkflowToast("Worksheet approved by QA successfully! All parameters are now finalized."); setShowApproveWorksheetDialog(false);
    } catch (error: any) { showWorkflowToast(`Error approving worksheet: ${error?.message || error}`, "error"); }
    finally { setIsApprovingWorksheet(false); }
  };

  const handlePrintReport = () => {
    if (normalizedWorksheetStatus !== "approved") return;
    setShowFoodPrintReport(true);
  };

  // ============================================================
  // SHELL
  // ============================================================

  // ============================================================
  // WORKSHEET ACTION VISIBILITY
  //
  // These rules are worksheet-level workflow rules.
  //
  // IMPORTANT:
  // They do NOT depend on LOD, Protein, Assay, Preparation
  // Management, or any preparation-specific implementation.
  //
  // V1-aligned workflow:
  //
  //   Draft
  //      -> Reviewer assigns analyst(s)
  //      -> Submit for Analysis
  //
  //   Submitted For Analysis
  //      -> parameters move through analysis/reviewer approval
  //      -> all parameters Approved
  //      -> Submit for QA Review
  //
  //   Submitted For QA Review
  //      -> QA validates/approves worksheet
  //      -> Approved
  //      -> Print Report
  //
  // The click/API implementations are intentionally NOT connected
  // at this migration stage.
  // ============================================================

  const normalizeStatus = (value: string | null | undefined) =>
    String(value ?? "")
      .trim()
      .toLowerCase()
      .replace(/[_-]+/g, " ")
      .replace(/\s+/g, " ");

  const normalizedWorksheetStatus =
    normalizeStatus(worksheetStatus);

  const areAllParametersApproved =
    addedParameters.length > 0 &&
    addedParameters.every(
      (parameter) =>
        normalizeStatus(parameterStatusPerParam[parameter.id] ?? parameter.status) === "approved"
    );

  // Save Draft remains available until the worksheet is finally
  // approved.
  const showSaveDraft =
    normalizedWorksheetStatus !== "approved";

  // V1:
  // - Reviewer only
  // - worksheet must be Draft or already Submitted For Analysis
  // - at least one newly-created parameter must exist
  //
  // A parameter only enters addedParameters in our current V2 flow
  // after analyst selection, so this also satisfies the requirement
  // that an analyst has been assigned.
  const showSubmitForAnalysis =
    normalizedRole === "reviewer" &&
    (
      normalizedWorksheetStatus === "draft" ||
      normalizedWorksheetStatus === "submitted for analysis"
    ) &&
    addedParameters.some(
      (parameter) =>
        normalizeStatus(parameter.status) === "created"
    );

  // V1:
  // Submit for QA Review must NOT appear immediately after
  // Submit for Analysis. It appears only after every parameter
  // has been Reviewer-approved.
  const showSubmitForQA =
    normalizedRole === "reviewer" &&
    normalizedWorksheetStatus === "submitted for analysis" &&
    areAllParametersApproved;

  // V1:
  // QA can approve the worksheet only while it is waiting for
  // QA validation.
  const showApproveWorksheet =
    normalizedRole === "qa" &&
    normalizedWorksheetStatus === "submitted for qa review";

  // V1:
  // Print Report is available ONLY after QA has approved the
  // worksheet and the worksheet status is Approved.
  const showPrintReport =
    normalizedWorksheetStatus === "approved";

  // ============================================================
  // ACTION STATE
  // ============================================================
  const isSaving = isSavingDraft;
  const saveSuccessState = saveSuccess;
  const showSubmitForAnalysisButton = showSubmitForAnalysis;
  const showSubmitForQAButton = showSubmitForQA;
  const showApproveWorksheetButton = showApproveWorksheet;
  const shellProps = {
    worksheetId: displayWorksheetId,
    status: worksheetStatus,
    role: localStorage.getItem("Role") ?? "",
    registrationNo,
    sampleName,

    onBack: handleBack,
    onSaveDraft: handleSaveDraft,

    isSaving,
    saveSuccess: saveSuccessState,
    isSubmitting,
    isSubmittingForQA,
    isApprovingWorksheet,

    showSaveDraft,
    showSubmitForAnalysis: showSubmitForAnalysisButton,
    showSubmitForQA: showSubmitForQAButton,
    showApproveWorksheet: showApproveWorksheetButton,
    showPrintReport,

    onSubmitForAnalysis: openSubmitForAnalysis,
    onSubmitForQA: openSubmitForQA,
    onApproveWorksheet: openApproveWorksheet,
    onPrintReport: handlePrintReport,
  };

  // Everything shown for the expanded parameter: overview, analysis lock/actions,
  // preparations, calculations. Drawn under that parameter's card.
  const renderParameterDetail = () => (
    <>
          {/* ====================================================
              V1 PARAMETER OVERVIEW

              Shown when the user clicks CLICK TO VIEW on a
              parameter card. Closing the overview collapses the
              same parameter card.
             ==================================================== */}

          {selectedParameter && (
            <FoodParameterOverview
              parameter={selectedParameter}
              onClose={() => setExpandedParameterId(null)}
              role={localStorage.getItem("Role") ?? ""}
              isReviewerApprovedForQA={
                ["reviewer", "qa"].includes(
                  (localStorage.getItem("Role") ?? "").toLowerCase()
                ) &&
                (selectedParameter.status ?? "")
                  .trim()
                  .toLowerCase() === "approved" &&
                [
                  "submitted for qa review",
                  "pending qa validation",
                ].includes(
                  (worksheetStatus ?? "")
                    .trim()
                    .toLowerCase()
                )
              }
              approvedByReviewer={
                selectedParameter.approvedByReviewer ?? null
              }
              approvedByReviewerName={
                selectedParameter.approvedByReviewerName ?? null
              }
              reviewerRemarks={
                selectedParameter.remarksByReviewer ?? null
              }
              analystComment={
                selectedParameter.remarksByAnalyst ?? null
              }
            />
          )}


          {selectedParameter && normalizedRole === "qa" &&
            normalizedWorksheetStatus === "submitted for qa review" &&
            selectedParameterStatus === "approved" && (
              <div className="mb-4 flex justify-end relative z-30">
                <button
                  type="button"
                  onClick={() => handleQARequestRevision(selectedParameter)}
                  className="px-4 py-2 bg-white border border-amber-300 text-amber-700 text-sm font-semibold rounded-lg hover:bg-amber-50 transition-colors shadow-sm"
                >
                  Request Revision
                </button>
              </div>
            )}

          {selectedParameter && (
            <>
            <AnalysisLockSection
              status={selectedParameterStatus}
              role={localStorage.getItem("Role") ?? ""}
              worksheetStatus={worksheetStatus}
              canUnlock={normalizedRole === "reviewer"}
              canDelete={normalizedRole === "reviewer"}
              onUnlock={() => handleInitiateUnlock(selectedParameter)}
              onDelete={() => undefined}
              onStartAnalysis={
                normalizedRole === "analyst" &&
                ["analysis pending"].includes(selectedParameterStatus)
                  ? () => handleStartAnalysis(selectedParameter)
                  : undefined
              }
              onCompleteAnalysis={
                normalizedRole === "analyst" &&
                (["analysis started", "analysis revision started"].includes(selectedParameterStatus) || revisionStartedParams.has(selectedParameter.id))
                  ? () => handleCompleteAnalysis(selectedParameter)
                  : undefined
              }
              onStartRevision={
                normalizedRole === "analyst" &&
                selectedParameterStatus === "analysis revision"
                  ? () => handleStartRevision(selectedParameter)
                  : undefined
              }
              onApprove={
                normalizedRole === "reviewer" &&
                selectedParameterStatus === "analysis completed"
                  ? () => handleApprove(selectedParameter)
                  : undefined
              }
              onRequestRevision={
                (normalizedRole === "reviewer" && selectedParameterStatus === "analysis completed") ||
                (normalizedRole === "qa" && normalizedWorksheetStatus === "submitted for qa review" && selectedParameterStatus === "approved")
                  ? () => normalizedRole === "qa" ? handleQARequestRevision(selectedParameter) : handleRequestRevision(selectedParameter)
                  : undefined
              }
              analystComment={remarksByAnalystPerParam[selectedParameter.id] ?? (selectedParameter as any).remarksByAnalyst ?? null}
              reviewerComment={remarksByReviewerPerParam[selectedParameter.id] ?? (selectedParameter as any).remarksByReviewer ?? (selectedParameter as any).revisionComments ?? remarksQAPerParam[selectedParameter.id] ?? (selectedParameter as any).remarksByQA ?? null}
              analysisStartDate={(selectedParameter as any).analysisStartDate ?? null}
              analysisCompletionDate={(selectedParameter as any).analysisCompletionDate ?? null}
              revisionStartDate={(selectedParameter as any).revisionStartDate ?? null}
              approvedAtReviewer={(selectedParameter as any).approvedAtReviewer ?? null}
            />

              {SHOW_REFERENCE_SECTIONS && (
                <>
              <div className="mb-4 flex justify-end">
                <button
                  type="button"
                  disabled={isPreparationLocked}
                  onClick={() => setShowCopyWorksheetDialog(true)}
                  className="flex items-center gap-2 px-3 py-1.5 bg-white border border-emerald-400 text-emerald-700 font-semibold rounded-lg hover:bg-emerald-50 transition-colors shadow-sm text-xs disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  Copy from Worksheet
                </button>
              </div>

              <FoodInstrumentSection
                isLocked={isPreparationLocked}
                role={localStorage.getItem("Role") ?? ""}
                parameterId={selectedParameter.id}
                instruments={instruments ?? []}
                addedInstruments={addedInstruments}
                showInstrumentDropdown={showInstrumentDropdown}
                instrumentSearch={instrumentSearch}
                searchFilteredInstruments={searchFilteredInstruments}
                instrumentRef={instrumentRef}
                isReferenceDataLoading={isReferenceDataLoading}
                referenceDataError={referenceDataError}
                formatDate={formatDate}
                onToggleDropdown={() =>
                  setShowInstrumentDropdown((value) => !value)
                }
                onSearch={setInstrumentSearch}
                onAddInstrument={handleAddInstrument}
                onRemoveInstrument={(instrumentId) =>
                  handleRemoveInstrument(
                    selectedParameter.id,
                    instrumentId
                  )
                }
              />

              <FoodChemicalSection
                isLocked={isPreparationLocked}
                role={localStorage.getItem("Role") ?? ""}
                parameterId={selectedParameter.id}
                chemicals={chemicals ?? []}
                addedChemicals={addedChemicals}
                showChemicalDropdown={showChemicalDropdown}
                chemicalSearch={chemicalSearch}
                searchFilteredChemicals={searchFilteredChemicals}
                chemicalRef={chemicalRef}
                isReferenceDataLoading={isReferenceDataLoading}
                referenceDataError={referenceDataError}
                formatDate={formatDate}
                onToggleDropdown={() =>
                  setShowChemicalDropdown((value) => !value)
                }
                onSearch={setChemicalSearch}
                onAddChemical={handleAddChemical}
                onRemoveChemical={(chemicalId) =>
                  handleRemoveChemical(
                    selectedParameter.id,
                    chemicalId
                  )
                }
              />

              <FoodStandardSection
                isLocked={isPreparationLocked}
                role={localStorage.getItem("Role") ?? ""}
                parameterId={selectedParameter.id}
                standards={standards ?? []}
                addedStandards={addedStandards}
                showStandardDropdown={showStandardDropdown}
                standardSearch={standardSearch}
                searchFilteredStandards={searchFilteredStandards}
                standardRef={standardRef}
                isReferenceDataLoading={isReferenceDataLoading}
                referenceDataError={referenceDataError}
                formatDate={formatDate}
                onToggleDropdown={() =>
                  setShowStandardDropdown((value) => !value)
                }
                onSearch={setStandardSearch}
                onAddStandard={handleAddStandard}
                onRemoveStandard={(standardId) =>
                  handleRemoveStandard(
                    selectedParameter.id,
                    standardId
                  )
                }
              />

                </>
              )}

              {SHOW_EXTRA_PREPARATION_SECTIONS && (
                <>
              <FoodAdditionalInfo
                parameterId={selectedParameter.id}
                enabled={
                  showAdditionalInfo[selectedParameter.id] ?? false
                }
                value={
                  additionalInfoPerParam[selectedParameter.id] ?? ""
                }
                isLocked={isPreparationLocked}
                onToggle={(checked) => {
                  if (isPreparationLocked) return;

                  setShowAdditionalInfo((prev) => ({
                    ...prev,
                    [selectedParameter.id]: checked,
                  }));

                  if (!checked) {
                    setAdditionalInfoPerParam((prev) => ({
                      ...prev,
                      [selectedParameter.id]: "",
                    }));
                  }
                }}
                onChange={(value) => {
                  if (isPreparationLocked) return;

                  setAdditionalInfoPerParam((prev) => ({
                    ...prev,
                    [selectedParameter.id]: value,
                  }));
                }}
              />

              <FoodBufferPreparation
                isLocked={isPreparationLocked}
                parameterId={selectedParameter.id}
                enabled={
                  showBufferPreparation[selectedParameter.id] ?? false
                }
                buffers={
                  bufferPreparationPerParam[selectedParameter.id] ?? []
                }
                onToggle={(checked) => {
                  if (isPreparationLocked) return;

                  setShowBufferPreparation((prev) => ({
                    ...prev,
                    [selectedParameter.id]: checked,
                  }));

                  if (!checked) {
                    setBufferPreparationPerParam((prev) => ({
                      ...prev,
                      [selectedParameter.id]: [],
                    }));
                  }
                }}
                onAdd={() =>
                  handleAddBufferPreparation(selectedParameter.id)
                }
                onRemove={(bufferId) =>
                  handleRemoveBufferPreparation(
                    selectedParameter.id,
                    bufferId
                  )
                }
                onStepChange={(
                  bufferId,
                  stepName,
                  field,
                  value
                ) =>
                  handleBufferPreparationStepChange(
                    selectedParameter.id,
                    bufferId,
                    stepName,
                    field,
                    value
                  )
                }
              />

              <FoodMobilePhasePreparation
                isLocked={isPreparationLocked}
                parameterId={selectedParameter.id}
                enabled={
                  showMobilePhasePreparation[
                    selectedParameter.id
                  ] ?? false
                }
                mobilePhases={
                  mobilePhasePerParam[selectedParameter.id] ?? []
                }
                onToggle={(checked) => {
                  if (isPreparationLocked) return;

                  setShowMobilePhasePreparation((prev) => ({
                    ...prev,
                    [selectedParameter.id]: checked,
                  }));
                }}
                onAdd={() =>
                  handleAddMobilePhase(selectedParameter.id)
                }
                onEdit={(id) =>
                  handleEditMobilePhase(
                    selectedParameter.id,
                    id
                  )
                }
                onRemove={(id) =>
                  handleRemoveMobilePhase(
                    selectedParameter.id,
                    id
                  )
                }
              />

              <AnimatePresence>
                {showMobilePhaseDialog[selectedParameter.id] && (
                  <PreparationEditorDialog
                    title={
                      editingMobilePhasePrepId
                        ? (
                            mobilePhasePerParam[
                              selectedParameter.id
                            ] ?? []
                          ).find(
                            (item) =>
                              item.id ===
                              editingMobilePhasePrepId
                          )?.label ??
                          "Mobile Phase Preparation"
                        : `Mobile Phase Preparation ${
                            (
                              mobilePhasePerParam[
                                selectedParameter.id
                              ] ?? []
                            ).length + 1
                          }`
                    }
                    onClose={() => {
                      setShowMobilePhaseDialog((prev) => ({
                        ...prev,
                        [selectedParameter.id]: false,
                      }));
                      setEditingMobilePhasePrepId(null);
                    }}
                    onSave={(content) =>
                      handleSaveMobilePhase(
                        selectedParameter.id,
                        "",
                        content
                      )
                    }
                    existingContent={
                      editingMobilePhasePrepId
                        ? (
                            mobilePhasePerParam[
                              selectedParameter.id
                            ] ?? []
                          ).find(
                            (item) =>
                              item.id ===
                              editingMobilePhasePrepId
                          )?.content
                        : undefined
                    }
                  />
                )}
              </AnimatePresence>

              <FoodDiluentPreparation
                isLocked={isPreparationLocked}
                parameterId={selectedParameter.id}
                enabled={
                  showDiluentPreparation[
                    selectedParameter.id
                  ] ?? false
                }
                diluentPreparations={
                  diluentPreparationsPerParam[
                    selectedParameter.id
                  ] ?? []
                }
                onToggle={(checked) => {
                  if (isPreparationLocked) return;

                  setShowDiluentPreparation((prev) => ({
                    ...prev,
                    [selectedParameter.id]: checked,
                  }));
                }}
                onAdd={() =>
                  handleAddDiluentPreparation(
                    selectedParameter.id
                  )
                }
                onEdit={(id) =>
                  handleEditDiluentPreparation(
                    selectedParameter.id,
                    id
                  )
                }
                onRemove={(id) =>
                  handleRemoveDiluentPreparation(
                    selectedParameter.id,
                    id
                  )
                }
              />

              <AnimatePresence>
                {showDiluentPrepDialog[selectedParameter.id] && (
                  <PreparationEditorDialog
                    title={
                      editingDiluentPrepId
                        ? (
                            diluentPreparationsPerParam[
                              selectedParameter.id
                            ] ?? []
                          ).find(
                            (item) =>
                              item.id === editingDiluentPrepId
                          )?.label ??
                          "Diluent Preparation"
                        : `Diluent Preparation ${
                            (
                              diluentPreparationsPerParam[
                                selectedParameter.id
                              ] ?? []
                            ).length + 1
                          }`
                    }
                    onClose={() => {
                      setShowDiluentPrepDialog((prev) => ({
                        ...prev,
                        [selectedParameter.id]: false,
                      }));
                      setEditingDiluentPrepId(null);
                    }}
                    onSave={(content) =>
                      handleSaveDiluentPreparation(
                        selectedParameter.id,
                        "",
                        content
                      )
                    }
                    existingContent={
                      editingDiluentPrepId
                        ? (
                            diluentPreparationsPerParam[
                              selectedParameter.id
                            ] ?? []
                          ).find(
                            (item) =>
                              item.id === editingDiluentPrepId
                          )?.content
                        : undefined
                    }
                  />
                )}
              </AnimatePresence>

                </>
              )}

              <CopyFromWorksheetDialog
                isOpen={showCopyWorksheetDialog}
                onClose={() =>
                  setShowCopyWorksheetDialog(false)
                }
                currentWorksheetId={worksheetId}
                sampleName={sampleName}
                targetParameterId={selectedParameter.id}
                fetchRequest={{
                  employeeId:
                    localStorage.getItem("EmployeeId") ?? "",
                  role:
                    localStorage.getItem("Role") ?? "",
                }}
                includeStandards={true}
                existingInstrumentIds={(
                  addedInstruments[selectedParameter.id] ?? []
                )
                  .map((item) => item.instrumentId)
                  .filter(
                    (id): id is string => Boolean(id)
                  )}
                existingChemicalIds={(
                  addedChemicals[selectedParameter.id] ?? []
                )
                  .map((item) => item.slno)
                  .filter(
                    (id): id is string => Boolean(id)
                  )}
                existingStandardIds={(
                  addedStandards[selectedParameter.id] ?? []
                )
                  .map((item) => item.serialNo)
                  .filter(
                    (id): id is string => Boolean(id)
                  )}
                onImport={(data) =>
                  handleImportFromWorksheet(
                    selectedParameter.id,
                    data
                  )
                }
              />

              <PreparationEngine
                key={selectedParameter.id}
                defaultGroupId={(() => { const code = String(availableParameters.find((p) => p.paraCode === selectedParameter.paraCode)?.groupCode ?? "").trim(); const byTest = activePreparationRegistry.find((d) => d.paraCodes?.includes(String(selectedParameter.paraCode ?? "").trim()))?.id; if (byTest) return byTest; return code ? activePreparationRegistry.find((d) => d.groupCodes?.includes(code))?.id : undefined; })()}
                registry={activePreparationRegistry}
                parameterId={selectedParameter.id}
                parameterName={selectedParameter.parameterName}
                parameterCode={selectedParameter.paraCode}
                role={localStorage.getItem("Role") ?? ""}
                isLocked={isPreparationLocked}
                canUnlockPreparation={canUnlockPreparation}
                canEditCalculations={canEditCalculations}
                // The parameter-level completion date is shared by every test on
                // the parameter. Modules that fall back to it would show a new
                // test (e.g. Amino Acid) as "completed" because another test
                // (e.g. Acid Value) was completed. Each saved preparation record
                // carries its own isPreparationCompleted / completedAt (see
                // handleSaveDraft), so modules must use only those.
                worksheet={preparationEngineWorksheet}
                ref={preparationEngineRef}
                // "Mark as Complete" inside a preparation module locks only that
                // module (each module keeps its own `completed` state). It must NOT
                // lock the whole parameter: that disabled "+ Add Preparation",
                // "Add Calculation" and every other section after the first test
                // was completed. The parameter lock is decided by the workflow
                // status only (Analysis Pending / Completed / Revision / Approved).
                onLockPreparation={() => undefined}
                onUnlockPreparation={() => undefined}
              />
            </>
          )}


          {selectedParameter && (
            <>
              {SHOW_SUITABILITY_AND_FILES && (
              <>
              <FoodSystemSuitability
                parameterId={selectedParameter.id}
                enabled={
                  showSystemSuitability[selectedParameter.id] || false
                }
                systemSuitabilities={
                  systemSuitabilityPerParam[selectedParameter.id] || []
                }
                onToggle={(checked) =>
                  setShowSystemSuitability((prev) => ({
                    ...prev,
                    [selectedParameter.id]: checked,
                  }))
                }
                onAdd={() =>
                  handleAddSystemSuitability(selectedParameter.id)
                }
                onRemove={(id) =>
                  handleRemoveSystemSuitability(
                    selectedParameter.id,
                    id
                  )
                }
                onStepChange={(
                  suitabilityId,
                  stepName,
                  field,
                  value
                ) =>
                  handleSystemSuitabilityStepChange(
                    selectedParameter.id,
                    suitabilityId,
                    stepName,
                    field,
                    value
                  )
                }
                onAddStep={(
                  suitabilityId,
                  stepName,
                  limitType
                ) =>
                  handleAddSystemSuitabilityStep(
                    selectedParameter.id,
                    suitabilityId,
                    stepName,
                    limitType
                  )
                }
                onRemoveStep={(
                  suitabilityId,
                  stepName
                ) =>
                  handleRemoveSystemSuitabilityStep(
                    selectedParameter.id,
                    suitabilityId,
                    stepName
                  )
                }
                isLocked={isPreparationLocked}
              />

              <FoodParameterFiles
                parameterId={selectedParameter.id}
                enabled={
                  Boolean(
                    getParamLevelFiles(selectedParameter.id).length > 0 ||
                    showParamFilesForParameter(
                      selectedParameter.id
                    )
                  )
                }
                files={getParamLevelFiles(selectedParameter.id)}
                onToggle={(checked) => {
                  setShowParamFiles((prev) => ({
                    ...prev,
                    [selectedParameter.id]: checked,
                  }));

                  if (!checked) {
                    updateFilesForSlot(
                      selectedParameter.id,
                      PARAM_LEVEL_KEY,
                      () => []
                    );
                  }
                }}
                onAdd={(newFiles) =>
                  handleAddParamFiles(
                    selectedParameter.id,
                    newFiles
                  )
                }
                onRemove={(index) =>
                  handleRemoveParamFile(
                    selectedParameter.id,
                    index
                  )
                }
                isLocked={isPreparationLocked}
              />
              </>
              )}
            {/* Removed: a full-card overlay was drawn here for the Analyst when the
                open parameter was "Analysis Completed". It covered the WHOLE
                worksheet card (absolute inset-0 inside the card), so the Analyst
                could not click any other parameter until the Reviewer acted.
                The parameter is already read-only through isPreparationLocked. */}
            </>
          )}

    </>
  );

  // ============================================================
  // LOADING
  // ============================================================

  if (isLoading) {
  return (
      <WorksheetShell {...shellProps}>
        <div
          className="
            min-h-full
            bg-[#10182d]
            px-4
            py-8
            md:px-6
          "
        >
          <div
            className="
              mx-auto
              max-w-[1000px]
              rounded-[14px]
              bg-white
              p-10
              text-center
              shadow-[0_4px_16px_rgba(15,23,42,0.20)]
            "
          >
            <div
              className="
                text-[14px]
                font-semibold
                text-slate-700
              "
            >
              Loading worksheet...
            </div>
          </div>
        </div>
      </WorksheetShell>
    );
  }

  // ============================================================
  // ERROR
  // ============================================================

  if (error || !worksheet) {
    return (
      <WorksheetShell {...shellProps}>
        <div
          className="
            min-h-full
            bg-[#10182d]
            px-4
            py-8
            md:px-6
          "
        >
          <div
            className="
              mx-auto
              max-w-[1000px]
              rounded-[14px]
              bg-white
              p-8
              shadow-[0_4px_16px_rgba(15,23,42,0.20)]
            "
          >
            <h1
              className="
                text-[21px]
                font-bold
                text-red-700
              "
            >
              Unable to load worksheet
            </h1>

            <p
              className="
                mt-3
                text-[13px]
                text-slate-600
              "
            >
              {error ?? "Worksheet not found."}
            </p>
          </div>
        </div>
      </WorksheetShell>
    );
  }

  // ============================================================
  // MAIN
  // ============================================================

  return (
    <>
      <WorksheetShell {...shellProps}>
      <div
        className="
          min-h-full
          bg-[#10182d]
          px-4
          py-6
          md:px-6
          md:py-8
        "
      >
        {/* ======================================================
            V1 MAIN WHITE WORKSHEET CARD
           ====================================================== */}

        <div
          className="
            mx-auto
            max-w-[1000px]
            rounded-[14px]
            bg-white
            px-7
            pb-10
            pt-7
            shadow-[0_4px_16px_rgba(15,23,42,0.20)]
            relative
            md:px-8
          "
        >

        <FoodWorksheetHeader
            worksheetId={displayWorksheetId}
            registrationNo={registrationNo}
            sampleName={sampleName}
            parameterCount={parameterCount}
            dueDate={dueDate}
            displayStatus={worksheetStatus}
        />

          {/* ====================================================
              V1 WORKSHEET INFORMATION
             ==================================================== */}

          <FoodWorksheetInfo
            sampleName={sampleParticulars}
            parameterName={testsRequired}
            methodName={methodsRequired}
          />

          {/* ====================================================
              FOOD PARAMETER MANAGEMENT

              V1 parameter-management behavior is now handled by
              the Food plugin component. Preparation Management is
              intentionally excluded from this migration phase.
             ==================================================== */}

          <FoodParameterManager
            parameterCount={parameterCount}
            addedParameters={addedParameters}
            availableParameters={availableToAdd}
            expandedParameterId={expandedParameterId}
            worksheetStatus={worksheetStatus}
            role={localStorage.getItem("Role") ?? ""}
            onAddParameter={handleAddParameter}
            onToggleParameter={handleToggleParameter}
            onDeleteParameter={handleDeleteParameter}
            renderExpandedContent={() => renderParameterDetail()}
          />

          {/* The parameter overview and everything below it now render
              directly under the expanded parameter card (see
              renderParameterDetail and renderExpandedContent above). */}

          <AnalystSelectionDialog
            isOpen={showAnalystDialog}
            onClose={() => {
              setShowAnalystDialog(false);
              setPendingParameter(null);
            }}
            analysts={analysts}
            onSelectAnalyst={handleAnalystSelected}
            lab={displayLab}
          />

          {selectedParameter && (
            <AnalysisLockSection
              status={selectedParameterStatus}
              role={localStorage.getItem("Role") ?? ""}
              worksheetStatus={worksheetStatus}
              canUnlock={false}
              canDelete={false}
              onUnlock={() => undefined}
              onDelete={() => undefined}
              onStartAnalysis={normalizedRole === "analyst" && selectedParameterStatus === "analysis pending" ? () => handleStartAnalysis(selectedParameter) : undefined}
              onCompleteAnalysis={normalizedRole === "analyst" && (selectedParameterStatus === "analysis started" || selectedParameterStatus === "analysis revision started" || revisionStartedParams.has(selectedParameter.id)) ? () => handleCompleteAnalysis(selectedParameter) : undefined}
              onStartRevision={normalizedRole === "analyst" && selectedParameterStatus === "analysis revision" ? () => handleStartRevision(selectedParameter) : undefined}
              onApprove={normalizedRole === "reviewer" && selectedParameterStatus === "analysis completed" ? () => handleApprove(selectedParameter) : undefined}
              onRequestRevision={normalizedRole === "reviewer" && selectedParameterStatus === "analysis completed" ? () => handleRequestRevision(selectedParameter) : normalizedRole === "qa" && normalizedWorksheetStatus === "submitted for qa review" && selectedParameterStatus === "approved" ? () => handleQARequestRevision(selectedParameter) : undefined}
              analystComment={remarksByAnalystPerParam[selectedParameter.id] ?? (selectedParameter as any).remarksByAnalyst ?? null}
              reviewerComment={remarksByReviewerPerParam[selectedParameter.id] ?? (selectedParameter as any).remarksByReviewer ?? (selectedParameter as any).revisionComments ?? remarksQAPerParam[selectedParameter.id] ?? (selectedParameter as any).remarksByQA ?? null}
              analysisStartDate={(selectedParameter as any).analysisStartDate ?? null}
              analysisCompletionDate={(selectedParameter as any).analysisCompletionDate ?? null}
              revisionStartDate={(selectedParameter as any).revisionStartDate ?? null}
              approvedAtReviewer={(selectedParameter as any).approvedAtReviewer ?? null}
              compact
            />
          )}

          {draftToast &&
            typeof document !== "undefined" &&
            createPortal(
              <div
                className="fixed inset-0 z-[99999] pointer-events-none"
                aria-live="polite"
                aria-atomic="true"
              >
                <div className="absolute right-6 top-6 pointer-events-auto">
                  <div
                    className={`relative w-[390px] max-w-[calc(100vw-32px)] overflow-hidden rounded-xl border border-slate-200 bg-white shadow-[0_12px_35px_rgba(15,23,42,0.20)] ${
                      saveSuccess
                        ? "border-l-4 border-l-emerald-500"
                        : "border-l-4 border-l-red-500"
                    }`}
                  >
                    <div className="flex min-h-[72px] items-center gap-3 px-4 py-3">
                      <div
                        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${
                          saveSuccess
                            ? "bg-emerald-50 text-emerald-600"
                            : "bg-red-50 text-red-600"
                        }`}
                      >
                        {saveSuccess ? (
                          <CheckCircle2 size={19} strokeWidth={2.4} />
                        ) : (
                          <X size={19} strokeWidth={2.4} />
                        )}
                      </div>

                      <div className="min-w-0 flex-1">
                        <p
                          className={`m-0 text-[13px] font-semibold leading-5 ${
                            saveSuccess ? "text-slate-800" : "text-red-700"
                          }`}
                        >
                          {draftToast}
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          setDraftToast(null);
                          setSaveSuccess(false);
                        }}
                        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                        aria-label="Close notification"
                      >
                        <X size={16} strokeWidth={2} />
                      </button>
                    </div>

                    <div
                      className={`h-[3px] w-full origin-left ${
                        saveSuccess ? "bg-emerald-500" : "bg-red-500"
                      }`}
                      style={{
                        animation: `${
                          saveSuccess
                            ? "worksheetDraftToastProgress 3s linear forwards"
                            : "worksheetDraftToastProgress 4s linear forwards"
                        }`,
                      }}
                    />
                  </div>
                </div>

                <style>{`
                  @keyframes worksheetDraftToastProgress {
                    from { transform: scaleX(1); }
                    to { transform: scaleX(0); }
                  }
                `}</style>
              </div>,
              document.body
            )}

        </div>
      </div>


      {/* V1 workflow confirmation dialogs */}
      <SubmitDialog
        isOpen={showSubmitDialog}
        isSubmitting={isSubmitting}
        onClose={() => setShowSubmitDialog(false)}
        onConfirm={handleSubmitForAnalysis}
        createdParametersCount={addedParameters.filter(p => normalizeStatus(parameterStatusPerParam[p.id] ?? p.status ?? "created") === "created").length}
      />

      <WorkflowActionDialog
        isOpen={showSubmitForQADialog}
        busy={isSubmittingForQA}
        title="Submit for QA Review"
        subtitle="Review before submission"
        confirmText="Submit for QA Review"
        busyText="Submitting..."
        warning="All Reviewer-approved parameters will be submitted to QA for final validation."
        onClose={() => { if (!isSubmittingForQA) setShowSubmitForQADialog(false); }}
        onConfirm={handleSubmitForQA}
      />

      <WorkflowActionDialog
        isOpen={showStartAnalysisDialog}
        busy={isStartingAnalysis}
        title="Start Analysis"
        subtitle="Begin analyst processing"
        parameterName={parameterForAnalysis?.parameterName ?? ""}
        parameterCode={parameterForAnalysis?.paraCode ?? ""}
        confirmText="Start Analysis"
        busyText="Starting..."
        warning="The parameter is protected while analysis is in progress."
        onClose={() => { if (!isStartingAnalysis) { setShowStartAnalysisDialog(false); setParameterForAnalysis(null); } }}
        onConfirm={() => handleConfirmStartAnalysis()}
      />

      {showCompleteAnalysisDialog && parameterForAnalysis && (
        <CompleteAnalysisDialog
          isOpen={showCompleteAnalysisDialog}
          isCompleting={isCompletingAnalysis}
          parameterName={parameterForAnalysis.parameterName ?? ""}
          parameterCode={parameterForAnalysis.paraCode ?? ""}
          onClose={() => {
            if (isCompletingAnalysis) return;
            setShowCompleteAnalysisDialog(false);
            setParameterForAnalysis(null);
          }}
          onConfirm={handleConfirmCompleteAnalysis}
        />
      )}

      <WorkflowActionDialog
        isOpen={showApproveDialog}
        busy={isApproving}
        title="Approve Parameter"
        subtitle="Finalize reviewer validation"
        parameterName={parameterForApproval?.parameterName ?? ""}
        parameterCode={parameterForApproval?.paraCode ?? ""}
        confirmText="Approve Parameter"
        busyText="Approving..."
        commentLabel="Reviewer Remarks (optional)"
        commentPlaceholder="Add reviewer remarks."
        onClose={() => { if (!isApproving) { setShowApproveDialog(false); setParameterForApproval(null); } }}
        onConfirm={handleConfirmApprove}
      />

      <WorkflowActionDialog
        isOpen={showRevisionDialog}
        busy={isRequestingRevision}
        title="Request Revision"
        subtitle="Send the parameter back to the analyst"
        parameterName={parameterForApproval?.parameterName ?? ""}
        parameterCode={parameterForApproval?.paraCode ?? ""}
        confirmText="Request Revision"
        busyText="Requesting..."
        commentLabel="Revision Comments"
        commentPlaceholder="Explain the changes required."
        warning="The parameter remains locked until the analyst starts the revision."
        onClose={() => { if (!isRequestingRevision) { setShowRevisionDialog(false); setParameterForApproval(null); } }}
        onConfirm={handleConfirmRevision}
      />

      <WorkflowActionDialog
        isOpen={showQARevisionDialog}
        busy={isQARequestingRevision}
        title="Request Revision"
        subtitle="Return the parameter to the analyst"
        parameterName={parameterForApproval?.parameterName ?? ""}
        parameterCode={parameterForApproval?.paraCode ?? ""}
        confirmText="Request Revision"
        busyText="Requesting..."
        commentLabel="QA Comments"
        commentPlaceholder="Explain the changes required."
        onClose={() => { if (!isQARequestingRevision) { setShowQARevisionDialog(false); setParameterForApproval(null); } }}
        onConfirm={handleConfirmQARevision}
      />

      {showApproveWorksheetDialog && (
        <ApproveWorksheetDialog
          isOpen={showApproveWorksheetDialog}
          isApproving={isApprovingWorksheet}
          worksheetId={displayWorksheetId}
          totalParameters={addedParameters.length}
          onClose={() => {
            if (isApprovingWorksheet) return;
            setShowApproveWorksheetDialog(false);
          }}
          onConfirm={handleApproveWorksheet}
        />
      )}

      {showUnlockDialog && workflowUnlockTarget && (
        <WorkflowActionDialog
          isOpen={showUnlockDialog}
          busy={isUnlocking}
          title="Unlock Parameter"
          subtitle="Return parameter to draft"
          parameterName={workflowUnlockTarget.parameterName ?? ""}
          parameterCode={workflowUnlockTarget.paraCode ?? ""}
          confirmText="Unlock"
          busyText="Unlocking..."
          warning="The worksheet will return to Draft so the parameter can be edited again."
          onClose={() => { if (!isUnlocking) { setShowUnlockDialog(false); setWorkflowUnlockTarget(null); } }}
          onConfirm={handleConfirmUnlock}
        />
      )}

      {workflowToast && (
        <div className={`fixed right-6 top-6 z-[100] rounded-xl px-4 py-3 text-sm font-semibold text-white shadow-2xl ${workflowToastType === "success" ? "bg-emerald-700" : "bg-red-700"}`}>
          {workflowToast}
        </div>
      )}
      {showFoodPrintReport && worksheet && (
        <FoodPrintReport
          worksheetInfo={worksheet}
          parameters={addedParameters}
          onClose={() => setShowFoodPrintReport(false)}
        />
      )}
    </WorksheetShell>
    </>
  );
}