import type { PreparationModuleDefinition } from "../../../core/preparation/ui/PreparationModuleDefinition";
import { createRaGroupModule } from "../preparations/group/RaGroupCalculationModule";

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
];