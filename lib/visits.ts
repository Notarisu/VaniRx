import { z } from "zod";
import { DOCTOR_LANGUAGES, PATIENT_LANGUAGES } from "@/lib/config";
import { AUDIO_BUCKET, unwrap, type Database } from "@/lib/db/client";
import type { DoctorRow, EncounterRow, ItemRow, PatientRow, PrescriptionRow, TurnRow } from "@/lib/db/records";
import { isLanguageCode, type LanguageCode } from "@/lib/languages";
import { recordedLanguages } from "@/lib/recordings";
import { SPECIALTIES } from "@/lib/rx/medicines";
import { UserError } from "@/lib/server/context";

export const patientLanguages = (): LanguageCode[] => [...new Set([...PATIENT_LANGUAGES, ...recordedLanguages()])];

const languageFrom = (allowed: () => readonly LanguageCode[]) =>
  z.string().refine((code): code is LanguageCode => isLanguageCode(code) && allowed().includes(code));

export const newVisitSchema = z.strictObject({
  doctor: z.strictObject({
    name: z.string().trim().min(1).max(80),
    registration_number: z.string().trim().min(1).max(40),
    specialty: z.string().refine((value) => SPECIALTIES.includes(value)),
    language: languageFrom(() => DOCTOR_LANGUAGES),
  }),
  patient: z.strictObject({
    name: z.string().trim().min(1).max(80),
    age: z.number().int().min(0).max(120).nullable(),
    language: languageFrom(patientLanguages),
  }),
});

export async function createVisit(db: Database, input: z.infer<typeof newVisitSchema>): Promise<string> {
  const doctor = unwrap<DoctorRow>(
    await db
      .from("doctors")
      .upsert({ ...input.doctor, updated_at: new Date().toISOString() }, { onConflict: "registration_number" })
      .select()
      .single(),
  );
  const patient = unwrap<PatientRow>(await db.from("patients").insert(input.patient).select().single());
  const visit = unwrap<EncounterRow>(
    await db.from("encounters").insert({ doctor_id: doctor.id, patient_id: patient.id }).select().single(),
  );
  unwrap(await db.from("prescriptions").insert({ encounter_id: visit.id }));
  return visit.id;
}

export interface Visit {
  encounter: EncounterRow;
  doctor: DoctorRow;
  patient: PatientRow;
}

export async function loadVisit(db: Database, id: string): Promise<Visit> {
  const encounter = unwrap<EncounterRow[]>(await db.from("encounters").select("*").eq("id", id).limit(1))[0];
  if (!encounter) throw new UserError(404, "This visit no longer exists.");
  const [doctor, patient] = await Promise.all([
    db.from("doctors").select("*").eq("id", encounter.doctor_id).single(),
    db.from("patients").select("*").eq("id", encounter.patient_id).single(),
  ]);
  return { encounter, doctor: unwrap<DoctorRow>(doctor), patient: unwrap<PatientRow>(patient) };
}

export async function loadTurns(db: Database, visitId: string): Promise<TurnRow[]> {
  return unwrap<TurnRow[]>(await db.from("turns").select("*").eq("encounter_id", visitId).order("position"));
}

export async function loadPrescriptions(db: Database, visitId: string): Promise<PrescriptionRow[]> {
  return unwrap<PrescriptionRow[]>(
    await db.from("prescriptions").select("*").eq("encounter_id", visitId).order("version", { ascending: false }),
  );
}

export async function loadItems(db: Database, prescriptionId: string): Promise<ItemRow[]> {
  return unwrap<ItemRow[]>(await db.from("rx_items").select("*").eq("prescription_id", prescriptionId).order("position"));
}

export interface VisitSummary {
  id: string;
  patientName: string;
  patientLanguage: LanguageCode;
  createdAt: string;
  stage: "talk" | "approved" | "changing";
}

export async function recentVisits(db: Database): Promise<VisitSummary[]> {
  const encounters = unwrap<EncounterRow[]>(
    await db.from("encounters").select("*").order("created_at", { ascending: false }).limit(10),
  );
  if (encounters.length === 0) return [];
  const [patientResult, prescriptionResult] = await Promise.all([
    db.from("patients").select("*").in("id", encounters.map((encounter) => encounter.patient_id)),
    db.from("prescriptions").select("*").in("encounter_id", encounters.map((encounter) => encounter.id)),
  ]);
  const patients = new Map(unwrap<PatientRow[]>(patientResult).map((patient) => [patient.id, patient]));
  const prescriptions = unwrap<PrescriptionRow[]>(prescriptionResult);
  return encounters.flatMap((encounter) => {
    const patient = patients.get(encounter.patient_id);
    if (!patient) return [];
    const own = prescriptions.filter((rx) => rx.encounter_id === encounter.id);
    const approved = own.some((rx) => rx.status === "approved");
    const drafting = own.some((rx) => rx.status === "draft");
    return [
      {
        id: encounter.id,
        patientName: patient.name,
        patientLanguage: patient.language,
        createdAt: encounter.created_at,
        stage: approved ? (drafting ? ("changing" as const) : ("approved" as const)) : ("talk" as const),
      },
    ];
  });
}

export async function lastDoctor(db: Database): Promise<DoctorRow | null> {
  const rows = unwrap<DoctorRow[]>(
    await db.from("doctors").select("*").order("updated_at", { ascending: false }).limit(1),
  );
  return rows[0] ?? null;
}

export async function deleteVisit(db: Database, id: string): Promise<void> {
  const paths = unwrap<string[] | null>(await db.rpc("delete_visit", { p_encounter: id })) ?? [];
  const files = paths.filter(Boolean);
  if (files.length > 0) unwrap(await db.storage.from(AUDIO_BUCKET).remove(files));
}

export async function recordAudit(
  db: Database,
  visitId: string,
  action: string,
  detail: Record<string, unknown> = {},
): Promise<void> {
  unwrap(await db.from("audit_log").insert({ encounter_id: visitId, action, detail }));
}
