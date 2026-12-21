import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence } from "framer-motion";
import { FileText, Pencil, Plus, Ruler, Trash2 } from "lucide-react";
import BlankPreparation from "./BlankPreparation";

export interface BlankPreparationItem {
  id: string;
  label: string;
  content: string;
}

interface Props {
  items: BlankPreparationItem[];
  isLocked: boolean;
  onChange: (items: BlankPreparationItem[]) => void;
  /** Increase this number to open the "new blank preparation" window. */
  openSignal?: number;
}

type ParsedResult = { label: string; value: string; unit: string };
type ParsedLimit = { label: string; min: string; max: string; unit: string };
type Parsed = { method: string; results: ParsedResult[]; limits: ParsedLimit[] };

const parse = (content: string): Parsed => {
  try {
    const data = JSON.parse(content);
    return {
      method: String(data?.method ?? ""),
      results: Array.isArray(data?.results) ? data.results : [],
      limits: Array.isArray(data?.limits) ? data.limits : [],
    };
  } catch {
    return { method: content ?? "", results: [], limits: [] };
  }
};

const hasText = (html: string) => html.replace(/<[^>]*>/g, "").replace(/&nbsp;/g, " ").trim() !== "";

const limitText = (l: ParsedLimit) => {
  const u = l.unit ? ` ${l.unit}` : "";
  if (l.min && l.max) return `${l.min} ≤ Result ≤ ${l.max}${u}`;
  if (l.min) return `Result ≥ ${l.min}${u}`;
  if (l.max) return `Result ≤ ${l.max}${u}`;
  return "";
};

const Dot = ({ on }: { on: boolean }) => (
  <span className={`h-2 w-2 rounded-full ${on ? "bg-emerald-300" : "bg-white/40"}`} />
);

export default function BlankPreparationSection({ items, isLocked, onChange, openSignal = 0 }: Props) {
  const [open, setOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  useEffect(() => {
    if (openSignal > 0) {
      setEditingId(null);
      setOpen(true);
    }
  }, [openSignal]);

  const editing = editingId ? items.find((item) => item.id === editingId) : undefined;

  const close = () => {
    setOpen(false);
    setEditingId(null);
  };

  const handleSave = (label: string, content: string) => {
    if (editingId) {
      onChange(items.map((item) => (item.id === editingId ? { ...item, label, content } : item)));
    } else {
      onChange([...items, { id: String(Date.now()), label, content }]);
    }
  };

  const dialog = createPortal(
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-2">
          <BlankPreparation
            onClose={close}
            onSave={handleSave}
            existingLabel={editing?.label}
            existingContent={editing?.content}
            isEditing={Boolean(editing)}
          />
        </div>
      )}
    </AnimatePresence>,
    document.body,
  );

  if (items.length === 0) return dialog;

  return (
    <section className="mb-8 overflow-hidden rounded-3xl border border-emerald-200 bg-gradient-to-br from-white via-emerald-50/30 to-white p-6 shadow-2xl">
      <div className="mb-6 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-700 to-emerald-900 shadow-lg">
            <Ruler className="h-5 w-5 text-white" />
          </div>
          <div>
            <h2 className="text-2xl font-bold text-emerald-900">Blank Preparation</h2>
            <p className="text-sm text-emerald-600">Custom Document Preparation</p>
          </div>
        </div>
        <div className="rounded-full bg-emerald-100 px-5 py-2 text-sm font-semibold text-emerald-700">
          {items.length} {items.length === 1 ? "Item" : "Items"}
        </div>
      </div>

      <div className="mb-4 flex items-center justify-between">
        <h3 className="flex items-center gap-3 text-lg font-bold text-emerald-900">
          <span className="h-6 w-1.5 rounded-full bg-emerald-800" />
          Preparation Documents
        </h3>
        <button
          type="button"
          disabled={isLocked}
          onClick={() => {
            setEditingId(null);
            setOpen(true);
          }}
          className="flex items-center gap-2 rounded-lg bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white shadow-md transition-all hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Plus className="h-4 w-4" />
          Add Preparation
        </button>
      </div>

      <div className="space-y-5">
        {items.map((item) => {
          const data = parse(item.content);
          const methodFilled = hasText(data.method);
          const filledResults = data.results.filter((r) => String(r?.value ?? "").trim() || r?.unit);
          const filledLimits = data.limits.filter((l) => String(l?.min ?? "").trim() || String(l?.max ?? "").trim());
          const done = [methodFilled, filledResults.length > 0, filledLimits.length > 0];
          const doneCount = done.filter(Boolean).length;

          return (
            <div key={item.id} className="overflow-hidden rounded-xl border-2 border-emerald-800/70 bg-white shadow-md">
              <div className="flex items-center justify-between bg-gradient-to-r from-emerald-800 to-emerald-950 px-5 py-4">
                <div className="flex items-center gap-4">
                  <div className="rounded-lg bg-white/20 p-2.5 text-white">
                    <FileText className="h-5 w-5" />
                  </div>
                  <div>
                    <div className="font-bold text-white">{item.label}</div>
                    <div className="mt-1 flex items-center gap-2 text-xs text-emerald-100">
                      <span className="flex gap-1.5">
                        {done.map((on, i) => (
                          <Dot key={i} on={on} />
                        ))}
                      </span>
                      <span>{doneCount}/3</span>
                      {filledResults.length > 0 && (
                        <span className="rounded-full bg-blue-100 px-2 py-0.5 font-semibold text-blue-800">
                          {filledResults.length} result{filledResults.length > 1 ? "s" : ""}
                        </span>
                      )}
                      {filledLimits.length > 0 && (
                        <span className="rounded-full bg-amber-100 px-2 py-0.5 font-semibold text-amber-800">
                          {filledLimits.length} limit{filledLimits.length > 1 ? "s" : ""}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingId(item.id);
                      setOpen(true);
                    }}
                    className="flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-sm font-semibold text-emerald-800 hover:bg-emerald-50"
                  >
                    <Pencil className="h-4 w-4" />
                    {isLocked ? "View" : "Edit"}
                  </button>
                  <button
                    type="button"
                    disabled={isLocked}
                    onClick={() => onChange(items.filter((x) => x.id !== item.id))}
                    className="flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-sm font-semibold text-red-600 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <Trash2 className="h-4 w-4" />
                    Delete
                  </button>
                </div>
              </div>

              <div className="space-y-4 p-5">
                <div className="overflow-hidden rounded-lg border border-emerald-200">
                  <div className="bg-emerald-50 px-4 py-2 text-xs font-bold uppercase tracking-wide text-emerald-900">
                    Method / Preparation
                  </div>
                  <div className="px-4 py-3 text-sm text-slate-700">
                    {methodFilled ? (
                      <div
                        className="blank-prep-html"
                        dangerouslySetInnerHTML={{ __html: data.method }}
                      />
                    ) : (
                      <span className="text-slate-400">—</span>
                    )}
                  </div>
                </div>

                <div className="overflow-hidden rounded-lg border border-blue-200">
                  <div className="bg-blue-50 px-4 py-2 text-xs font-bold uppercase tracking-wide text-blue-900">
                    Results / Reported Values ({data.results.length})
                  </div>
                  <div className="space-y-2 px-4 py-3 text-sm">
                    {data.results.map((r, i) => (
                      <div key={i} className="flex items-center gap-3">
                        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-blue-100 text-xs font-bold text-blue-700">
                          {i + 1}
                        </span>
                        <span className="w-24 text-slate-600">{r.label}</span>
                        <span className="font-semibold text-slate-800">
                          {String(r.value ?? "").trim() ? `${r.value}${r.unit ? ` ${r.unit}` : ""}` : "–"}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="overflow-hidden rounded-lg border border-amber-200">
                  <div className="bg-amber-50 px-4 py-2 text-xs font-bold uppercase tracking-wide text-amber-900">
                    Acceptance Limits ({data.limits.length})
                  </div>
                  <div className="px-4 py-3 text-sm">
                    {filledLimits.length === 0 ? (
                      <span className="italic text-slate-400">No limit set</span>
                    ) : (
                      <div className="space-y-1">
                        {filledLimits.map((l, i) => (
                          <div key={i} className="font-mono font-semibold text-amber-900">
                            {l.label}: {limitText(l)}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <style>{`
        .blank-prep-html table { border-collapse: collapse; width: 100%; margin: 8px 0; }
        .blank-prep-html td, .blank-prep-html th { border: 1px solid #059669; padding: 6px 10px; }
        .blank-prep-html th { background: #ecfdf5; font-weight: 600; }
        .blank-prep-html ul { list-style: disc; padding-left: 1.5rem; }
        .blank-prep-html ol { list-style: decimal; padding-left: 1.5rem; }
        .blank-prep-html h1 { font-size: 1.35rem; font-weight: 700; }
        .blank-prep-html h2 { font-size: 1.1rem; font-weight: 700; }
        .blank-prep-html h3 { font-size: 0.95rem; font-weight: 600; }
      `}</style>

      {dialog}
    </section>
  );
}