import type { PreparationModuleDefinition } from "../../../core/preparation/ui/PreparationModuleDefinition";
import { createRaGroupModule } from "../preparations/group/RaGroupCalculationModule";
import { createRaVitaminModule } from "../preparations/vitamin/RaVitaminCalculationModule";

/**
 * RA lab preparation groups. The old RA preparations (residue, LC/GC pesticides,
 * etc.) are no longer used. Each group below has no preparation steps, only the
 * calculation. groupCodes are the TRN205.TRN2GROUPCD values (OCODEMST type GM).
 */
export const raPreparationModuleRegistry: readonly PreparationModuleDefinition[] = [
  createRaGroupModule({ id: "ra.pesticides", title: "Pesticides", calculationType: "ra_pesticides", groupCodes: ["0231"] }),
  createRaGroupModule({ id: "ra.vocs", title: "Volatile Organic Compounds", calculationType: "ra_vocs", groupCodes: ["0245"] }),
  createRaGroupModule({ id: "ra.antibiotics", title: "Antibiotics", calculationType: "ra_antibiotics", groupCodes: ["0207"] }),
  createRaGroupModule({ id: "ra.pahpcb", title: "PAH & PCB", calculationType: "ra_pah_pcb", groupCodes: ["0234", "0236"] }),
  createRaGroupModule({ id: "ra.melamine", title: "Melamine", calculationType: "ra_melamine", groupCodes: ["0256"] }),
  // Vitamins: formula chosen by test code.
  createRaVitaminModule({
    id: "ra.vitamin-b12",
    title: "Vitamin B12 (Cyanocobalamin)",
    calculationType: "ra_vitamin_b12",
    paraCodes: ["H018337"],
    formulaText: {
      FR: "(Ins Conc × Vol Makeup × 4) ÷ (Sample Weight × 20)",
      FRK: "(Ins Conc × Vol Makeup) ÷ (Sample Weight × 10)",
    },
    compute: (ic, vol, sw, variant) =>
      variant === "FRK" ? (ic * vol) / (sw * 10) : (ic * vol * 4) / (sw * 20),
    volumeMakeup: { FR: "50", FRK: "25" },
  }),
  createRaVitaminModule({
    id: "ra.vitamin-b9",
    title: "Vitamin B9 (Folic Acid)",
    calculationType: "ra_vitamin_b9",
    paraCodes: ["H018344"],
    formulaText: {
      FR: "(Ins Conc × Vol Makeup) ÷ Sample Weight",
      FRK: "(Ins Conc × Vol Makeup) ÷ (Sample Weight × 10)",
    },
    compute: (ic, vol, sw, variant) =>
      variant === "FRK" ? (ic * vol) / (sw * 10) : (ic * vol) / sw,
    volumeMakeup: { FR: "25", FRK: "100" },
  }),
];