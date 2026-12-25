import { suggestAllergies } from "@/lib/rx/allergies";
import { blockingFlags, checkItem } from "@/lib/rx/checks";
import { extractItems } from "@/lib/rx/extract";
import { vocabularyFor } from "@/lib/rx/vocabulary";
import { speak } from "@/lib/sarvam/bulbul";
import { dictate } from "@/lib/sarvam/dictate";
import type { SarvamContext } from "@/lib/sarvam/http";
import { transcribe } from "@/lib/sarvam/saaras";
import { checkTranslation, translate } from "@/lib/talk/translate";
import { TEMPLATES } from "@/lib/templates";
import { buildInstruction } from "@/lib/templates/line";
import { AZITHROMYCIN, STORY } from "./story";
import { demoRunSchema, type DemoRun } from "./types";

export interface RecordedDemo {
  run: DemoRun;
  files: Map<string, Buffer>;
}

const clipOf = (audio: Buffer) => new Blob([new Uint8Array(audio)], { type: "audio/mpeg" });

/** Runs the demo story through the same code as live mode. Refuses to save a run that does not tell the story. */
export async function recordDemo(ctx: SarvamContext, now: Date, onStep: (step: string) => void): Promise<RecordedDemo> {
  const { doctor, patient } = STORY;
  const files = new Map<string, Buffer>();
  const save = (name: string, audio: Buffer) => {
    files.set(name, audio);
    return `/demo/${name}`;
  };

  const turns: DemoRun["turns"] = [];
  for (const [index, { speaker, text }] of STORY.turns.entries()) {
    onStep(`Talk, turn ${index + 1} of ${STORY.turns.length}`);
    const [from, to] = speaker === "doctor" ? [doctor.language, patient.language] : [patient.language, doctor.language];
    const spoken = await speak(ctx, text, from);
    const transcript = await transcribe(ctx, clipOf(spoken), from);
    const translated = await translate(ctx, transcript, from, to);
    const { back, flags } = await checkTranslation(ctx, transcript, translated, from, to);
    const heardByPatient = speaker === "doctor" && flags.length === 0;
    turns.push({
      speaker,
      source_text: transcript,
      translated_text: translated.translation,
      back_translation: back,
      status: flags.length === 0 ? "passed" : "flagged",
      flags,
      spokenAudio: save(`turn-${index + 1}.mp3`, spoken),
      translatedAudio: heardByPatient
        ? save(`turn-${index + 1}-translated.mp3`, await speak(ctx, translated.translation, to))
        : null,
    });
  }

  onStep("Finding the allergy");
  const suggestions = await suggestAllergies(
    ctx,
    turns
      .filter(({ speaker }) => speaker === "patient")
      .map((turn) => ({ original: turn.source_text, translation: turn.translated_text })),
  );
  const allergy = suggestions.find(({ matches }) => matches === "penicillin");
  if (!allergy) throw new Error("The app did not find the penicillin allergy in the conversation.");

  onStep("Dictating the prescription");
  const dictationAudio = await speak(ctx, STORY.dictation, doctor.language);
  const dictation = await dictate(ctx, clipOf(dictationAudio), doctor.language, vocabularyFor(doctor.specialty, []));
  const { items } = await extractItems(ctx, dictation.text);
  const drafted = items.find(({ medicine_generic }) => medicine_generic === "Amoxicillin");
  if (!drafted) throw new Error("The app did not draft an amoxicillin line from the dictation.");
  const context = { others: [], allergies: suggestions, corrections: dictation.corrections };
  const draftedFlags = checkItem(drafted, context);
  if (!draftedFlags.some(({ code }) => code === "allergy")) throw new Error("The allergy conflict was not flagged.");

  onStep("Making the patient's audio");
  if (blockingFlags(checkItem(AZITHROMYCIN, context)).length > 0) throw new Error("The changed medicine did not pass the checks.");
  const templates = TEMPLATES[patient.language];
  const instruction = templates && buildInstruction(AZITHROMYCIN, templates);
  if (!instruction) throw new Error("The changed medicine does not fit the patient's template.");
  const instructionAudio = save("instruction.mp3", await speak(ctx, instruction, patient.language));

  const run = demoRunSchema.parse({
    kind: "recorded",
    recordedAt: now.toISOString(),
    doctor: { name: doctor.name, language: doctor.language },
    patient,
    turns,
    allergy,
    dictation: { ...dictation, audio: save("dictation.mp3", dictationAudio) },
    drafted,
    draftedFlags: draftedFlags.map(({ code, severity, message }) => ({ code, severity, message })),
    approved: AZITHROMYCIN,
    instruction,
    instructionAudio,
  } satisfies DemoRun);
  return { run, files };
}
