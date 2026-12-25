import type { DictationRecord, ItemRow, PrescriptionRow } from "@/lib/db/records";
import { DatabaseError, unwrap, type Database } from "@/lib/db/client";
import { explainLine } from "@/lib/explain";
import { ensureClip } from "@/lib/clips";
import { bulbulSpeaks, type LanguageCode } from "@/lib/languages";
import { createToken, hashToken, linkExpiry } from "@/lib/patient-link";
import { readRecordedLanguage } from "@/lib/recordings";
import { adviceDosageProblem } from "@/lib/rx/advice";
import { toAllergy } from "@/lib/rx/allergy-match";
import { blockingFlags, checkItem, type CheckContext } from "@/lib/rx/checks";
import { applyEdit } from "@/lib/rx/edit";
import { extractItems } from "@/lib/rx/extract";
import { emptyFields, rxFieldsSchema, type Allergy, type RxFields, type RxFlag } from "@/lib/rx/types";
import { vocabularyFor } from "@/lib/rx/vocabulary";
import { dictate } from "@/lib/sarvam/dictate";
import { describeError } from "@/lib/server/route";
import { UserError, type Live } from "@/lib/server/context";
import { checkTranslation, translate } from "@/lib/talk/translate";
import { loadItems, loadPrescriptions, loadVisit, recordAudit, type Visit } from "@/lib/visits";

type Services = Pick<Live, "db" | "sarvam">;

const now = () => new Date().toISOString();

export const fieldsOf = (row: ItemRow): RxFields => {
  const { id: _id, prescription_id: _rx, flags: _flags, approved_at: _approved, position: _position, ...fields } =
    row as ItemRow & { position?: number };
  return rxFieldsSchema.parse(fields);
};

export async function loadDraft(db: Database, visitId: string): Promise<PrescriptionRow> {
  const draft = (await loadPrescriptions(db, visitId)).find((rx) => rx.status === "draft");
  if (!draft) throw new UserError(409, "This prescription is already approved. Choose Change prescription to edit it.");
  return draft;
}

function contextFor(item: ItemRow, items: readonly ItemRow[], draft: PrescriptionRow, allergies: Allergy[]): CheckContext {
  return {
    others: items.filter((other) => other.id !== item.id),
    allergies,
    corrections: draft.dictations.flatMap((dictation) => dictation.corrections),
  };
}

/** Keeps an override only while the conflict it was written for is still the same one. */
function keepOverrides(flags: RxFlag[], before: readonly RxFlag[]): RxFlag[] {
  return flags.map((flag) => {
    const known = before.find((old) => old.code === "allergy" && old.message === flag.message && old.override_reason);
    return known?.override_reason ? { ...flag, override_reason: known.override_reason } : flag;
  });
}

/** Runs every check again on the whole draft. A line that no longer passes loses its approval. */
export async function recheckDraft(db: Database, visitId: string): Promise<{ draft: PrescriptionRow; items: ItemRow[] }> {
  const [{ encounter }, draft] = await Promise.all([loadVisit(db, visitId), loadDraft(db, visitId)]);
  const items = await loadItems(db, draft.id);
  const checked = await Promise.all(
    items.map(async (item) => {
      const flags = keepOverrides(checkItem(fieldsOf(item), contextFor(item, items, draft, encounter.allergies)), item.flags);
      const approved_at =
        encounter.allergy_status === "unconfirmed" || blockingFlags(flags).length > 0 ? null : item.approved_at;
      if (JSON.stringify(flags) === JSON.stringify(item.flags) && approved_at === item.approved_at) return item;
      unwrap(await db.from("rx_items").update({ flags, approved_at }).eq("id", item.id));
      return { ...item, flags, approved_at };
    }),
  );
  return { draft, items: checked };
}

async function recentGenerics(db: Database, doctorId: string): Promise<string[]> {
  const encounters = unwrap<{ id: string }[]>(
    await db.from("encounters").select("id").eq("doctor_id", doctorId).order("created_at", { ascending: false }).limit(10),
  );
  const prescriptions = unwrap<{ id: string }[]>(
    await db.from("prescriptions").select("id").eq("status", "approved").in("encounter_id", encounters.map(({ id }) => id)),
  );
  if (prescriptions.length === 0) return [];
  const items = unwrap<{ medicine_generic: string | null }[]>(
    await db.from("rx_items").select("medicine_generic").in("prescription_id", prescriptions.map(({ id }) => id)),
  );
  return [...new Set(items.flatMap(({ medicine_generic }) => medicine_generic ?? []))];
}

export type DictationEvent =
  | { type: "stage"; stage: "listening" | "drafting" }
  | { type: "done"; dictation: DictationRecord; added: number; formFailed: boolean }
  | { type: "error"; message: string };

export async function addDictation(
  { db, sarvam }: Services,
  visitId: string,
  clips: Blob[],
  send: (event: DictationEvent) => void,
): Promise<void> {
  const { doctor } = await loadVisit(db, visitId);
  const draft = await loadDraft(db, visitId);
  const vocabulary = vocabularyFor(doctor.specialty, await recentGenerics(db, doctor.id));

  send({ type: "stage", stage: "listening" });
  const parts = await Promise.all(clips.map((clip) => dictate(sarvam, clip, doctor.language, vocabulary)));
  const dictation: DictationRecord = {
    transcript: parts.map((part) => part.transcript).join(" ").trim(),
    text: parts.map((part) => part.text).join(" ").trim(),
    corrections: parts.flatMap((part) => part.corrections),
    degraded: parts.find((part) => part.degraded)?.degraded ?? null,
  };
  if (!dictation.text) throw new UserError(422, "No speech was heard. Hold the button and speak close to the microphone.");

  send({ type: "stage", stage: "drafting" });
  const { items, failed } = await extractItems(sarvam, dictation.text);
  unwrap(await db.from("prescriptions").update({ dictations: [...draft.dictations, dictation] }).eq("id", draft.id));
  for (const item of items) unwrap(await db.from("rx_items").insert({ ...item, prescription_id: draft.id }));
  await recheckDraft(db, visitId);
  send({ type: "done", dictation, added: failed ? 0 : items.length, formFailed: failed });
}

export async function addBlankItem(db: Database, visitId: string): Promise<void> {
  const draft = await loadDraft(db, visitId);
  unwrap(await db.from("rx_items").insert({ ...emptyFields(), prescription_id: draft.id }));
  await recheckDraft(db, visitId);
}

async function findDraftItem(db: Database, visitId: string, itemId: string) {
  const draft = await loadDraft(db, visitId);
  const items = await loadItems(db, draft.id);
  const item = items.find(({ id }) => id === itemId);
  if (!item) throw new UserError(404, "This line no longer exists.");
  return { draft, items, item };
}

function changedFields(before: RxFields, after: RxFields): string[] {
  return (Object.keys(after) as (keyof RxFields)[]).filter(
    (field) => JSON.stringify(before[field]) !== JSON.stringify(after[field]),
  );
}

/** Saves an edit without approving it. Any change removes an earlier approval and any override. */
export async function editItem(db: Database, visitId: string, itemId: string, fields: RxFields): Promise<void> {
  const { item } = await findDraftItem(db, visitId, itemId);
  const before = fieldsOf(item);
  const after = applyEdit(before, fields);
  const changed = changedFields(before, after);
  if (changed.length === 0) return;
  unwrap(await db.from("rx_items").update({ ...after, flags: [], approved_at: null }).eq("id", itemId));
  await recordAudit(db, visitId, "item_edited", {
    item: itemId,
    before: Object.fromEntries(changed.map((field) => [field, before[field as keyof RxFields]])),
    after: Object.fromEntries(changed.map((field) => [field, after[field as keyof RxFields]])),
  });
  await recheckDraft(db, visitId);
}

export async function removeItem(db: Database, visitId: string, itemId: string): Promise<void> {
  const { item } = await findDraftItem(db, visitId, itemId);
  unwrap(await db.from("rx_items").delete().eq("id", itemId));
  await recordAudit(db, visitId, "item_removed", { item: itemId, medicine: item.medicine_generic });
  await recheckDraft(db, visitId);
}

export async function reopenItem(db: Database, visitId: string, itemId: string): Promise<void> {
  await findDraftItem(db, visitId, itemId);
  unwrap(await db.from("rx_items").update({ approved_at: null }).eq("id", itemId));
}

export async function approveItem(
  db: Database,
  visitId: string,
  itemId: string,
  fields: RxFields,
  overrideReason: string | null,
): Promise<void> {
  await editItem(db, visitId, itemId, fields);
  const { encounter } = await loadVisit(db, visitId);
  if (encounter.allergy_status === "unconfirmed") {
    throw new UserError(409, "Confirm the allergy list, or choose None reported, before approving a medicine.");
  }
  const { draft, items, item } = await findDraftItem(db, visitId, itemId);
  const current = fieldsOf(item);
  let flags = keepOverrides(checkItem(current, contextFor(item, items, draft, encounter.allergies)), item.flags);
  const reason = overrideReason?.trim() ?? "";
  const conflicts = flags.filter((flag) => flag.code === "allergy" && !flag.override_reason);
  if (reason && conflicts.length > 0) {
    flags = flags.map((flag) => (flag.code === "allergy" ? { ...flag, override_reason: reason } : flag));
  }
  const blocked = blockingFlags(flags);
  if (blocked.length > 0) throw new UserError(409, blocked.map((flag) => flag.message).join(" "));

  if (reason && conflicts.length > 0) {
    await recordAudit(db, visitId, "allergy_overridden", { item: itemId, medicine: current.medicine_generic, reason });
  }
  await recordAudit(db, visitId, "item_approved", { item: itemId, version: draft.version, ...current });
  unwrap(await db.from("rx_items").update({ flags, approved_at: now() }).eq("id", itemId));
}

export async function confirmAllergies(db: Database, visitId: string, labels: string[]): Promise<void> {
  await loadDraft(db, visitId);
  const allergies: Allergy[] = labels.map(toAllergy);
  const allergy_status = allergies.length > 0 ? "listed" : "none_reported";
  unwrap(await db.from("encounters").update({ allergies, allergy_status }).eq("id", visitId));
  await recordAudit(db, visitId, "allergies_confirmed", { allergy_status, allergies });
  await recheckDraft(db, visitId);
}

export async function saveAdvice({ db, sarvam }: Services, visitId: string, text: string): Promise<void> {
  const { doctor, patient } = await loadVisit(db, visitId);
  const draft = await loadDraft(db, visitId);
  const cleared = {
    advice_text: null,
    advice_translation: null,
    advice_back_translation: null,
    advice_status: "none",
    advice_flags: [],
    advice_approved_at: null,
  };
  if (!text) {
    unwrap(await db.from("prescriptions").update(cleared).eq("id", draft.id));
    return;
  }
  const problem = adviceDosageProblem(text);
  if (problem) throw new UserError(422, problem);

  if (doctor.language === patient.language) {
    unwrap(await db.from("prescriptions").update({ ...cleared, advice_text: text, advice_status: "passed" }).eq("id", draft.id));
    return;
  }
  const translated = await translate(sarvam, text, doctor.language, patient.language);
  const { back, flags } = await checkTranslation(sarvam, text, translated, doctor.language, patient.language);
  unwrap(
    await db
      .from("prescriptions")
      .update({
        advice_text: text,
        advice_translation: translated.translation,
        advice_back_translation: back,
        advice_status: flags.length === 0 ? "passed" : "flagged",
        advice_flags: flags,
        advice_approved_at: null,
      })
      .eq("id", draft.id),
  );
}

export async function approveAdvice(db: Database, visitId: string): Promise<void> {
  const draft = await loadDraft(db, visitId);
  if (!draft.advice_text || draft.advice_status !== "passed") {
    throw new UserError(409, "This advice has not passed the translation checks. Reword it and check again.");
  }
  unwrap(await db.from("prescriptions").update({ advice_approved_at: now() }).eq("id", draft.id));
  await recordAudit(db, visitId, "advice_approved", { advice: draft.advice_text, translation: draft.advice_translation });
}

const APPROVAL_PROBLEMS: Record<string, string> = {
  allergies_unconfirmed: "Confirm the allergy list, or choose None reported.",
  no_items: "Add at least one medicine.",
  items_unapproved: "Approve every medicine first.",
  advice_unapproved: "Approve the general advice, or clear it.",
  not_a_draft: "This prescription is already approved.",
};

export async function createPatientLink(db: Database, visitId: string): Promise<string> {
  const approved = (await loadPrescriptions(db, visitId)).some((rx) => rx.status === "approved");
  if (!approved) throw new UserError(409, "Approve the prescription first.");
  const token = createToken();
  unwrap(
    await db
      .from("encounters")
      .update({ share_token_hash: hashToken(token), share_expires_at: linkExpiry().toISOString() })
      .eq("id", visitId),
  );
  await recordAudit(db, visitId, "patient_link_created");
  return token;
}

/** Approves the whole prescription. Returns a new patient link only when the visit has none yet. */
export async function approvePrescription(db: Database, visitId: string): Promise<{ token: string | null }> {
  const { draft, items } = await recheckDraft(db, visitId);
  if (items.some((item) => item.approved_at === null)) throw new UserError(409, "Approve every medicine first.");
  try {
    unwrap(await db.rpc("approve_prescription", { p_id: draft.id }));
  } catch (error) {
    const problem = error instanceof DatabaseError ? APPROVAL_PROBLEMS[error.reason] : undefined;
    if (problem) throw new UserError(409, problem);
    throw error;
  }
  await recordAudit(db, visitId, "prescription_approved", { version: draft.version });
  const { encounter } = await loadVisit(db, visitId);
  return { token: encounter.share_token_hash ? null : await createPatientLink(db, visitId) };
}

export async function startRevision(db: Database, visitId: string): Promise<void> {
  try {
    unwrap(await db.rpc("start_revision", { p_encounter: visitId }));
  } catch (error) {
    if (error instanceof DatabaseError && error.reason === "nothing_to_revise") {
      throw new UserError(409, "There is no approved prescription to change.");
    }
    if (error instanceof DatabaseError && error.reason.includes("one_draft_per_encounter")) return;
    throw error;
  }
  await recordAudit(db, visitId, "revision_started");
  await recheckDraft(db, visitId);
}

export async function discardRevision(db: Database, visitId: string): Promise<void> {
  const draft = await loadDraft(db, visitId);
  if (draft.version === 1) throw new UserError(409, "There is no earlier version to go back to.");
  unwrap(await db.from("prescriptions").delete().eq("id", draft.id));
  await recordAudit(db, visitId, "revision_discarded", { version: draft.version });
}

export interface ClipOutcome {
  id: string;
  label: string;
  state: "ready" | "none" | "failed";
  problem?: string;
}

export const adviceForPatient = (rx: PrescriptionRow): string | null => rx.advice_translation ?? rx.advice_text;

function clipsNeeded(rx: PrescriptionRow, items: readonly ItemRow[], language: LanguageCode) {
  const recorded = bulbulSpeaks(language) ? null : readRecordedLanguage(language);
  const lines = items.map((item) => {
    const explanation = explainLine(fieldsOf(item), language, recorded);
    return {
      id: item.id,
      label: item.medicine_generic ?? "",
      text: explanation.kind === "synthetic" ? explanation.text : null,
      recorded: explanation.kind === "recorded",
    };
  });
  const advice = adviceForPatient(rx);
  return advice && bulbulSpeaks(language) ? [...lines, { id: "advice", label: "General advice", text: advice, recorded: false }] : lines;
}

/** Creates the clips for the approved version. Safe to repeat: finished clips are never made again. */
export async function makePatientAudio({ db, sarvam }: Services, visitId: string): Promise<ClipOutcome[]> {
  const { patient }: Visit = await loadVisit(db, visitId);
  const approved = (await loadPrescriptions(db, visitId)).find((rx) => rx.status === "approved");
  if (!approved) throw new UserError(409, "Approve the prescription first.");
  const needed = clipsNeeded(approved, await loadItems(db, approved.id), patient.language);
  return Promise.all(
    needed.map(async ({ id, label, text, recorded }): Promise<ClipOutcome> => {
      if (text === null) return { id, label, state: recorded ? "ready" : "none" };
      try {
        await ensureClip({ db, sarvam }, { text, language: patient.language, kind: "instruction", visitId });
        return { id, label, state: "ready" };
      } catch (error) {
        return { id, label, state: "failed", problem: describeError(error).message };
      }
    }),
  );
}
