import { forwardRef, useImperativeHandle, useState } from "react";
import { BiTestTube } from "react-icons/bi";
import { RA_CONC_UNIT, RA_VOLUME_UNIT, RA_WEIGHT_UNIT } from "../group/raUnits";
import type { PreparationModuleHandle } from "../../../../core/preparation/ui/PreparationModuleHandle";
import type { PreparationModuleDefinition } from "../../../../core/preparation/ui/PreparationModuleDefinition";

// RA lab Vitamin B12 / B9: calculation only, no preparation steps.
// The formula is chosen by test code (see paraCodes) and FR / FRK sets the
// default Volume Makeup (it stays editable).

export interface RaVitaminConfig {
  id: string;
  title: string;
  calculationType: string;
  /** TRN205.TRN2HEADER test codes this formula applies to. */
  paraCodes: readonly string[];
  formulaText: { FR: string; FRK: string };
  compute: (insConc: number, volMakeup: number, sampleWeight: number, variant: "FR" | "FRK") => number;
  volumeMakeup: { FR: string; FRK: string };
}

type Variant = "FR" | "FRK";

interface RaVitaminCalc {
  id: number;
  label: string;
  variant: Variant;
  instrumentConc: string;
  volumeMakeup: string;
  sampleWeight: string;
  calculationResult: string | null;
  calculationResultUnit: string | null;
}

interface RaVitaminDraft {
  samplePreparations: unknown[];
  files: unknown[];
  calculations: RaVitaminCalc[];
  completed: boolean;
  completedAt: string | null;
}

export interface RaVitaminModuleProps {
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

const toNumber = (value: string): number | null => {
  const text = String(value ?? "").trim();
  if (text === "") return null;
  const n = Number(text);
  return Number.isFinite(n) ? n : null;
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

const inputClass =
  "w-full rounded-lg border border-emerald-300 px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-emerald-400 disabled:bg-gray-100";
const labelClass = "mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500";

export function createRaVitaminModule(config: RaVitaminConfig) {
  const createCalculation = (variant: Variant): RaVitaminCalc => ({
    id: Date.now(),
    label: "Calculation 1",
    variant,
    instrumentConc: "",
    volumeMakeup: config.volumeMakeup[variant],
    sampleWeight: "",
    calculationResult: null,
    calculationResultUnit: null,
  });

  const fromData = (data: Record<string, unknown>, fallback: RaVitaminCalc): RaVitaminCalc => ({
    ...fallback,
    id: typeof data.id === "number" ? data.id : fallback.id,
    label: typeof data.label === "string" ? data.label : fallback.label,
    variant: data.variant === "FRK" ? "FRK" : "FR",
    instrumentConc: data.instrumentConc != null ? String(data.instrumentConc) : "",
    volumeMakeup:
      data.volumeMakeup != null ? String(data.volumeMakeup) : fallback.volumeMakeup,
    sampleWeight: data.sampleWeight != null ? String(data.sampleWeight) : "",
    calculationResult: data.calculationResult != null ? String(data.calculationResult) : null,
    calculationResultUnit:
      data.calculationResultUnit != null ? String(data.calculationResultUnit) : null,
  });

  const compute = (calc: RaVitaminCalc): string | null => {
    const ic = toNumber(calc.instrumentConc);
    const vol = toNumber(calc.volumeMakeup);
    const sw = toNumber(calc.sampleWeight);
    if (ic === null || vol === null || sw === null || sw === 0) return null;
    const value = config.compute(ic, vol, sw, calc.variant);
    return Number.isFinite(value) ? String(Number(value.toFixed(4))) : null;
  };

  const Module = forwardRef<
    PreparationModuleHandle<RaVitaminDraft, unknown>,
    RaVitaminModuleProps
  >((props, ref) => {
    const { isLocked, canEditCalculations = false } = props;
    const [calc, setCalc] = useState<RaVitaminCalc>(() => createCalculation("FR"));
    const locked = isLocked || !canEditCalculations;
    const result = compute(calc);

    const setField = (field: "instrumentConc" | "volumeMakeup" | "sampleWeight", value: string) => {
      if (locked) return;
      setCalc((current) => ({ ...current, [field]: value }));
    };

    // Changing FR / FRK resets Volume Makeup to that variant's default.
    const setVariant = (variant: Variant) => {
      if (locked) return;
      setCalc((current) => ({ ...current, variant, volumeMakeup: config.volumeMakeup[variant] }));
    };

    useImperativeHandle(
      ref,
      () => ({
        getDraft: (): RaVitaminDraft => ({
          samplePreparations: [],
          files: [],
          calculations: [
            { ...calc, calculationResult: result, calculationResultUnit: result !== null ? RA_CONC_UNIT : null },
          ],
          completed: false,
          completedAt: null,
        }),
        loadDraft: (draft) => {
          const first = (draft as Partial<RaVitaminDraft> | undefined)?.calculations?.[0];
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
            <p className="text-sm text-emerald-600">RA Laboratory • Vitamins</p>
          </div>
        </div>

        <div className="mx-6 rounded-2xl border border-emerald-200 bg-white/70 p-6 shadow-lg">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
            <div>
              <label className={labelClass}>Type</label>
              <select
                value={calc.variant}
                disabled={locked}
                onChange={(e) => setVariant(e.target.value as Variant)}
                className={inputClass}
              >
                <option value="FR">FR</option>
                <option value="FRK">FRK</option>
              </select>
            </div>
            <div>
              <label className={labelClass}>Instrument Concentration <span className="normal-case">({RA_CONC_UNIT})</span></label>
              <input type="text" inputMode="decimal" value={calc.instrumentConc} disabled={locked}
                onChange={(e) => setField("instrumentConc", e.target.value)} className={inputClass} />
            </div>
            <div>
              <label className={labelClass}>Volume Makeup <span className="normal-case">({RA_VOLUME_UNIT})</span></label>
              <input type="text" inputMode="decimal" value={calc.volumeMakeup} disabled={locked}
                onChange={(e) => setField("volumeMakeup", e.target.value)} className={inputClass} />
            </div>
            <div>
              <label className={labelClass}>Sample Weight <span className="normal-case">({RA_WEIGHT_UNIT})</span></label>
              <input type="text" inputMode="decimal" value={calc.sampleWeight} disabled={locked}
                onChange={(e) => setField("sampleWeight", e.target.value)} className={inputClass} />
            </div>
          </div>

          <div className="mt-5 rounded-lg border border-emerald-200 bg-slate-50 p-3 text-center font-mono text-xs text-slate-700">
            {config.formulaText[calc.variant]}
          </div>

          <div className="mt-4 rounded-lg border-2 border-emerald-300 px-4 py-3">
            <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">Result</div>
            <div className="text-xl font-bold text-emerald-900">{result !== null ? `${result} ${RA_CONC_UNIT}` : "—"}</div>
          </div>
        </div>
      </div>
    );
  });
  Module.displayName = `${config.title.replace(/[^A-Za-z0-9]/g, "")}RaVitaminModule`;

  const definition: PreparationModuleDefinition = {
    id: config.id,
    title: config.title,
    component: Module,
    calculationType: config.calculationType,
    paraCodes: config.paraCodes,
  };
  return definition;
}