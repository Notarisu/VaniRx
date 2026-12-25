import { ensureClip, readClip } from "@/lib/clips";
import { unwrap, type Database } from "@/lib/db/client";
import type { TurnRow } from "@/lib/db/records";
import { bulbulSpeaks } from "@/lib/languages";
import { suggestAllergies, type AllergySuggestion } from "@/lib/rx/allergies";
import { speak } from "@/lib/sarvam/bulbul";
import { transcribe } from "@/lib/sarvam/saaras";
import { UserError, type Live } from "@/lib/server/context";
import { loadTurns, loadVisit, recordAudit } from "@/lib/visits";
import { phraseText } from "./phrasebook";
import { checkTranslation, translate } from "./translate";

type Services = Pick<Live, "db" | "sarvam">;

export type TurnEvent =
  | { type: "stage"; stage: "transcribing" | "translating" | "checking" }
  | { type: "turn"; turn: TurnRow }
  | { type: "error"; message: string };

export async function giveConsent(db: Database, visitId: string): Promise<void> {
  const { encounter } = await loadVisit(db, visitId);
  if (encounter.consent_at) return;
  unwrap(await db.from("encounters").update({ consent_at: new Date().toISOString() }).eq("id", visitId));
  await recordAudit(db, visitId, "consent_given");
}

export async function addTurn(
  { db, sarvam }: Services,
  visitId: string,
  speaker: TurnRow["speaker"],
  clips: Blob[],
  send: (event: TurnEvent) => void,
): Promise<void> {
  const { encounter, doctor, patient } = await loadVisit(db, visitId);
  if (!encounter.consent_at) throw new UserError(403, "Ask for consent before recording.");
  const [from, to] = speaker === "doctor" ? [doctor.language, patient.language] : [patient.language, doctor.language];

  send({ type: "stage", stage: "transcribing" });
  const heard = await Promise.all(clips.map((clip) => transcribe(sarvam, clip, from)));
  const transcript = heard.filter(Boolean).join(" ").trim();
  if (!transcript) throw new UserError(422, "No speech was heard. Hold the button and speak close to the microphone.");

  const base = { encounter_id: visitId, speaker, source_language: from, target_language: to };
  if (from === to) {
    const same = { ...base, source_text: transcript, status: "passed" };
    send({ type: "turn", turn: unwrap<TurnRow>(await db.from("turns").insert(same).select().single()) });
    return;
  }

  send({ type: "stage", stage: "translating" });
  const translated = await translate(sarvam, transcript, from, to);
  const pending = unwrap<TurnRow>(
    await db
      .from("turns")
      .insert({ ...base, source_text: transcript, translated_text: translated.translation, status: "checking" })
      .select()
      .single(),
  );
  send({ type: "turn", turn: pending });

  send({ type: "stage", stage: "checking" });
  const { back, flags } = await checkTranslation(sarvam, transcript, translated, from, to);
  const status = flags.length === 0 ? "passed" : "flagged";
  const checked = unwrap<TurnRow>(
    await db.from("turns").update({ back_translation: back, status, flags }).eq("id", pending.id).select().single(),
  );
  send({ type: "turn", turn: checked });
}

export async function askPhrase(db: Database, visitId: string, phraseId: string): Promise<TurnRow> {
  const { doctor, patient } = await loadVisit(db, visitId);
  const source = phraseText(doctor.language, phraseId);
  const translated = phraseText(patient.language, phraseId);
  if (!source || !translated) throw new UserError(404, "This question is not available in this language.");
  return unwrap<TurnRow>(
    await db
      .from("turns")
      .insert({
        encounter_id: visitId,
        speaker: "doctor",
        phrase_id: phraseId,
        source_language: doctor.language,
        target_language: patient.language,
        source_text: source,
        translated_text: doctor.language === patient.language ? null : translated,
        status: "passed",
      })
      .select()
      .single(),
  );
}

/** The one way a doctor's words become sound. Refuses anything that has not passed the checks. */
export async function turnAudio({ db, sarvam }: Services, visitId: string, turnId: string): Promise<Blob | Buffer> {
  const turn = unwrap<TurnRow[]>(await db.from("turns").select("*").eq("id", turnId).eq("encounter_id", visitId).limit(1))[0];
  if (!turn || turn.speaker !== "doctor") throw new UserError(404, "There is no audio for this message.");
  if (turn.status !== "passed") throw new UserError(409, "This translation has not passed the checks, so it is not played.");
  const text = turn.translated_text ?? turn.source_text;
  const language = turn.target_language;
  if (!bulbulSpeaks(language)) throw new UserError(409, "There is no voice for this language.");
  if (!turn.phrase_id) return speak(sarvam, text, language);

  await ensureClip({ db, sarvam }, { text, language, kind: "phrase", visitId: null });
  const clip = await readClip({ db }, text, language);
  if (!clip) throw new UserError(503, "The audio could not be loaded. Try again.");
  return clip;
}

export async function allergySuggestions({ db, sarvam }: Services, visitId: string): Promise<AllergySuggestion[]> {
  const { encounter } = await loadVisit(db, visitId);
  const turns = (await loadTurns(db, visitId)).filter((turn) => turn.speaker === "patient");
  if (encounter.allergy_suggestions && encounter.allergy_suggested_turns === turns.length) {
    return encounter.allergy_suggestions;
  }
  const suggestions = await suggestAllergies(
    sarvam,
    turns.map((turn) => ({ original: turn.source_text, translation: turn.translated_text })),
  );
  unwrap(
    await db
      .from("encounters")
      .update({ allergy_suggestions: suggestions, allergy_suggested_turns: turns.length })
      .eq("id", visitId),
  );
  return suggestions;
}
