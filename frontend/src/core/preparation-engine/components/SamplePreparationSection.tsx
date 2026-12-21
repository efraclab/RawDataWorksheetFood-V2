import React, { useState } from "react";
import { ChevronDown } from "lucide-react";
import EmptySamplePreparation from "./EmptySamplePreparation";

export interface SamplePreparationSectionProps<TPreparation> {
    title: string;
    preparations: readonly TPreparation[];
    isLocked?: boolean;

    onAddPreparation: () => void;
    onRemovePreparation: (
        preparation: TPreparation,
        index: number
    ) => void;

    renderPreparation: (
        preparation: TPreparation,
        index: number
    ) => React.ReactNode;
}

const SamplePreparationSection = <TPreparation,>({
    title,
    preparations,
    isLocked = false,
    onAddPreparation,
    renderPreparation,
}: SamplePreparationSectionProps<TPreparation>) => {
    // The preparation steps start collapsed so the Calculations are the
    // first thing on screen. Adding a preparation opens them.
    const [open, setOpen] = useState(false);

    const handleAdd = () => {
        setOpen(true);
        onAddPreparation();
    };

    return (
        <div className="p-6">
            <div className="mb-6 flex items-center justify-between">
                <div className="flex items-center gap-3">
                    <h3 className="flex items-center gap-2.5 text-lg font-bold tracking-tight text-emerald-800">
                        <span className="h-6 w-1.5 rounded-full bg-gradient-to-b from-emerald-700 to-emerald-900" />
                        {title}
                    </h3>
                </div>

                <button
                    type="button"
                    onClick={handleAdd}
                    disabled={isLocked}
                    className={`
                        rounded-xl
                        bg-emerald-600
                        px-5
                        py-2.5
                        text-sm
                        font-semibold
                        text-white
                        shadow-lg
                        transition-all
                        duration-200
                        hover:bg-emerald-700
                        ${
                            isLocked
                                ? "cursor-not-allowed opacity-50 hover:bg-emerald-600"
                                : ""
                        }
                    `}
                >
                    + Add Preparation
                </button>
            </div>

            {preparations.length === 0 ? (
                <EmptySamplePreparation
                    onAddPreparation={onAddPreparation}
                    isLocked={isLocked}
                />
            ) : (
                <>
                    <button
                        type="button"
                        onClick={() => setOpen((value) => !value)}
                        aria-expanded={open}
                        className="mb-4 flex w-full items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-left text-sm font-semibold text-emerald-800 transition-colors hover:bg-emerald-100"
                    >
                        <span>
                            Preparation steps ({preparations.length}){" "}
                            <span className="font-normal text-emerald-600">
                                {open ? "- click to hide" : "- click to view"}
                            </span>
                        </span>
                        <ChevronDown
                            className={`h-5 w-5 transition-transform duration-200 ${
                                open ? "rotate-180" : ""
                            }`}
                        />
                    </button>

                    {open && (
                        <div className="space-y-5">
                            {preparations.map((preparation, index) => (
                                <React.Fragment key={index}>
                                    {renderPreparation(preparation, index)}
                                </React.Fragment>
                            ))}
                        </div>
                    )}
                </>
            )}
        </div>
    );
};

export default SamplePreparationSection;