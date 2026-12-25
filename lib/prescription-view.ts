import type { Database } from "@/lib/db/client";
import type { EncounterRow, ItemRow, PrescriptionRow } from "@/lib/db/records";
import { loadItems, loadPrescriptions, loadVisit } from "@/lib/visits";

export interface PrescriptionView {
  allergyStatus: EncounterRow["allergy_status"];
  allergies: EncounterRow["allergies"];
  prescription: PrescriptionRow | null;
  items: ItemRow[];
}

/** The state of the review screen. Every change on that screen returns a fresh copy. */
export async function prescriptionView(db: Database, visitId: string): Promise<PrescriptionView> {
  const [{ encounter }, prescriptions] = await Promise.all([loadVisit(db, visitId), loadPrescriptions(db, visitId)]);
  const prescription = prescriptions.find((rx) => rx.status === "draft") ?? null;
  return {
    allergyStatus: encounter.allergy_status,
    allergies: encounter.allergies,
    prescription,
    items: prescription ? await loadItems(db, prescription.id) : [],
  };
}
