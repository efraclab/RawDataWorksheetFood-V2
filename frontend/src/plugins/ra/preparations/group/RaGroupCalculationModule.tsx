import { forwardRef, useImperativeHandle, useState } from "react";
import { BiTestTube } from "react-icons/bi";
import { getRaWorksheetKey } from "./raWorksheetKey";
import { RA_CONC_UNIT, RA_WEIGHT_UNIT } from "./raUnits";
import type { PreparationModuleHandle } from "../../../../core/preparation/ui/PreparationModuleHandle";
import type { PreparationModuleDefinition } from "../../../../core/preparation/ui/PreparationModuleDefinition";

// ---------------------------------------------------------------------------
// RA lab parameter groups (Pesticides, VOCs, Antibiotics, PAH & PCB, Melamine).
// There are NO preparation steps. Only one calculation:
//
//        Sample Weight x Instrument Conc.
//        --------------------------------  x 100
//               Spike Conc.
//
// Saved through the generic worksheet persistence as one calculation row
// (calculationType = config.calculationType).
// ---------------------------------------------------------------------------

export interface RaGroupConfig {
  id: string;
  title: string;
  calculationType: string;
  /** TRN205.TRN2GROUPCD values that belong to this group. */
  groupCodes: readonly string[];
}

interface RaCalculation {
  id: number;
  label: string;
  sampleWeight: string;
  instrumentConc: string;
  spikeConc: string;
  calculationResult: string | null;
  calculationResultUnit: string | null;
}

interface RaDraft {
  samplePreparations: unknown[];
  files: unknown[];
  calculations: RaCalculation[];
  completed: boolean;
  completedAt: string | null;
}

export interface RaGroupModuleProps {
  preparationId: string;
  parameterId: number;
  parameterName?: string | null;
  parameterCode?: string | null;
  role: string;
  isLocked: boolean;
  canUnlockPreparation?: boolean;
  canEditCalculations?: boolean;
  onLockPreparation: (parameterId: number) => void;
  onUnlockPreparation: (parameterId: number) => void;
}

const SW_MIN = 4.9802;
const SW_MAX = 5.0223;

// One automatic Sample Weight per WORKSHEET (not per parameter): the value is
// derived from the worksheet id, so every parameter of that worksheet gets the
// same number and a different worksheet gets a different number. The same
// worksheet always gives the same number, so it survives reloads.
const defaultSampleWeight = (seed: string): string => {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  const r = ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  return (SW_MIN + r * (SW_MAX - SW_MIN)).toFixed(4);
};

const createCalculation = (seed: string): RaCalculation => ({
  id: Date.now(),
  label: "Calculation 1",
  sampleWeight: defaultSampleWeight(seed),
  instrumentConc: "0.000",
  spikeConc: "10.0",
  calculationResult: null,
  calculationResultUnit: RA_CONC_UNIT,
});

const toNumber = (value: string): number | null => {
  const text = String(value ?? "").trim();
  if (text === "") return null;
  const n = Number(text);
  return Number.isFinite(n) ? n : null;
};

const compute = (calc: RaCalculation): string | null => {
  const sw = toNumber(calc.sampleWeight);
  const ic = toNumber(calc.instrumentConc);
  const spike = toNumber(calc.spikeConc);
  if (sw === null || ic === null || spike === null || spike === 0) return null;
  return String(Number(((sw * ic) / spike * 100).toFixed(4)));
};

const normalize = (v: unknown) =>
  String(v ?? "").trim().toLowerCase().replace(/[^a-z0-9]/g, "");

const parseData = (value: unknown): Record<string, unknown> => {
  if (value && typeof value === "object") return value as Record<string, unknown>;
  if (typeof value !== "string") return {};
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
};

const fromData = (data: Record<string, unknown>, fallback: RaCalculation): RaCalculation => ({
  ...fallback,
  id: typeof data.id === "number" ? data.id : fallback.id,
  label: typeof data.label === "string" ? data.label : fallback.label,
  sampleWeight: data.sampleWeight != null ? String(data.sampleWeight) : fallback.sampleWeight,
  instrumentConc: data.instrumentConc != null ? String(data.instrumentConc) : fallback.instrumentConc,
  spikeConc: data.spikeConc != null ? String(data.spikeConc) : fallback.spikeConc,
  calculationResult: data.calculationResult != null ? String(data.calculationResult) : null,
  calculationResultUnit:
    data.calculationResultUnit != null ? String(data.calculationResultUnit) : RA_CONC_UNIT,
});

const inputClass =
  "w-full rounded-lg border border-emerald-300 px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-emerald-400 disabled:bg-gray-100";

export function createRaGroupModule(config: RaGroupConfig) {
  const Module = forwardRef<PreparationModuleHandle<RaDraft, unknown>, RaGroupModuleProps>(
    (props, ref) => {
      const { parameterId, isLocked, canEditCalculations = false } = props;

      const [calc, setCalc] = useState<RaCalculation>(() => createCalculation(getRaWorksheetKey() || String(parameterId)));
      const locked = isLocked || !canEditCalculations;

      const result = compute(calc);

      const update = (field: "sampleWeight" | "instrumentConc" | "spikeConc", value: string) => {
        if (locked) return;
        setCalc((current) => ({ ...current, [field]: value }));
      };

      useImperativeHandle(
        ref,
        () => ({
          getDraft: (): RaDraft => ({
            samplePreparations: [],
            files: [],
            calculations: [{ ...calc, calculationResult: result, calculationResultUnit: RA_CONC_UNIT }],
            completed: false,
            completedAt: null,
          }),

          loadDraft: (draft) => {
            if (!draft || typeof draft !== "object") return;
            const first = (draft as Partial<RaDraft>).calculations?.[0];
            if (first) setCalc((current) => fromData(first as unknown as Record<string, unknown>, current));
          },

          restoreFromWorksheet: async (worksheet) => {
            if (!worksheet || typeof worksheet !== "object") return;
            const rows = (worksheet as { calculations?: unknown[] }).calculations;
            const saved = (Array.isArray(rows) ? rows : []).find(
              (item) =>
                normalize((item as Record<string, unknown>)?.calculationType) ===
                normalize(config.calculationType),
            ) as Record<string, unknown> | undefined;
            if (!saved) return;
            setCalc((current) => fromData(parseData(saved.data), current));
          },
        }),
        [calc, result],
      );

      return (
        <div className="mt-8 overflow-hidden rounded-3xl border border-emerald-200 bg-gradient-to-br from-white via-emerald-50/30 to-white pb-8 shadow-2xl">
          <div className="flex items-center gap-3 px-6 py-5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-700 to-emerald-900 shadow-lg">
              <BiTestTube className="h-5 w-5 text-white" />
            </div>
            <div>
              <h2 className="text-2xl font-bold text-emerald-900">{config.title} Calculation</h2>
              <p className="text-sm text-emerald-600">RA Laboratory • {config.title}</p>
            </div>
          </div>

          <div className="mx-6 rounded-2xl border border-emerald-200 bg-white/70 p-6 shadow-lg">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Sample Weight <span className="normal-case">({RA_WEIGHT_UNIT})</span>
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  value={calc.sampleWeight}
                  disabled={locked}
                  onChange={(e) => update("sampleWeight", e.target.value)}
                  className={inputClass}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Instrument Concentration <span className="normal-case">({RA_CONC_UNIT})</span>
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  value={calc.instrumentConc}
                  disabled={locked}
                  onChange={(e) => update("instrumentConc", e.target.value)}
                  className={inputClass}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Spike Concentration <span className="normal-case">({RA_CONC_UNIT})</span>
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  value={calc.spikeConc}
                  disabled={locked}
                  onChange={(e) => update("spikeConc", e.target.value)}
                  className={inputClass}
                />
              </div>
            </div>

            <div className="mt-5 rounded-lg border border-emerald-200 bg-slate-50 p-3 text-center font-mono text-xs text-slate-700">
              (Sample Weight × Instrument Conc.) ÷ Spike Conc. × 100
            </div>

            <div className="mt-4 rounded-lg border-2 border-emerald-300 px-4 py-3">
              <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">Result</div>
              <div className="text-xl font-bold text-emerald-900">
                {result !== null ? `${result} ${RA_CONC_UNIT}` : "—"}
              </div>
            </div>
          </div>
        </div>
      );
    },
  );
  Module.displayName = `${config.title.replace(/[^A-Za-z0-9]/g, "")}RaGroupModule`;

  const definition: PreparationModuleDefinition = {
    id: config.id,
    title: config.title,
    component: Module,
    calculationType: config.calculationType,
    groupCodes: config.groupCodes,
  };
  return definition;
}