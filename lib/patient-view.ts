import { readClip } from "@/lib/clips";
import { unwrap, type Database } from "@/lib/db/client";
import type { DoctorRow, EncounterRow, ItemRow, PatientRow } from "@/lib/db/records";
import { explainLine, type Explanation } from "@/lib/explain";
import { bulbulSpeaks } from "@/lib/languages";
import { hashToken, isTokenShape } from "@/lib/patient-link";
import { adviceForPatient, fieldsOf } from "@/lib/prescriptions";
import { readRecordedLanguage } from "@/lib/recordings";
import type { RxFields } from "@/lib/rx/types";
import { TEMPLATES } from "@/lib/templates";
import { loadItems, loadPrescriptions, loadVisit } from "@/lib/visits";

export interface PatientLine {
  id: string;
  fields: RxFields;
  explanation: Explanation;
}

export interface PatientView {
  doctor: DoctorRow;
  patient: PatientRow;
  approvedAt: string;
  version: number;
  reviewed: boolean;
  lines: PatientLine[];
  advice: { original: string; text: string } | null;
}

export type PatientLinkResult = { state: "ready"; view: PatientView } | { state: "changing" } | { state: "unavailable" };

const toLine = (item: ItemRow, patient: PatientRow, recorded: ReturnType<typeof readRecordedLanguage>): PatientLine => {
  const fields = fieldsOf(item);
  return { id: item.id, fields, explanation: explainLine(fields, patient.language, recorded) };
};

/** Everything a patient link may show. Reads only an approved version, never a draft. */
export async function openPatientLink(db: Database, token: string): Promise<PatientLinkResult> {
  if (!isTokenShape(token)) return { state: "unavailable" };
  const encounter = unwrap<EncounterRow[]>(
    await db.from("encounters").select("*").eq("share_token_hash", hashToken(token)).limit(1),
  )[0];
  if (!encounter?.share_expires_at || Date.parse(encounter.share_expires_at) <= Date.now()) return { state: "unavailable" };

  const prescriptions = await loadPrescriptions(db, encounter.id);
  const approved = prescriptions.find((rx) => rx.status === "approved");
  if (!approved?.approved_at) return { state: "unavailable" };
  // While a change is being made, the older instructions may be wrong, so they are not shown.
  if (prescriptions.some((rx) => rx.status === "draft")) return { state: "changing" };

  const { doctor, patient } = await loadVisit(db, encounter.id);
  const recorded = bulbulSpeaks(patient.language) ? null : readRecordedLanguage(patient.language);
  const items = (await loadItems(db, approved.id)).filter((item) => item.approved_at !== null);
  const advice = approved.advice_approved_at ? adviceForPatient(approved) : null;
  return {
    state: "ready",
    view: {
      doctor,
      patient,
      approvedAt: approved.approved_at,
      version: approved.version,
      reviewed: recorded?.reviewed ?? TEMPLATES[patient.language]?.reviewed ?? false,
      lines: items.map((item) => toLine(item, patient, recorded)),
      advice: advice && approved.advice_text ? { original: approved.advice_text, text: advice } : null,
    },
  };
}

export async function patientClip(db: Database, token: string, clipId: string): Promise<Blob | null> {
  const result = await openPatientLink(db, token);
  if (result.state !== "ready") return null;
  const { view } = result;
  const line = view.lines.find(({ id }) => id === clipId);
  const text = clipId === "advice" ? view.advice?.text : line?.explanation.kind === "synthetic" ? line.explanation.text : null;
  return text ? readClip({ db }, text, view.patient.language) : null;
}
