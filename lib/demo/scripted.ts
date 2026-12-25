import { toAllergy } from "@/lib/rx/allergy-match";
import { checkItem } from "@/lib/rx/checks";
import { emptyFields, type RxFields } from "@/lib/rx/types";
import { TEMPLATES } from "@/lib/templates";
import { buildInstruction } from "@/lib/templates/line";
import { AZITHROMYCIN, STORY } from "./story";
import type { DemoRun } from "./types";

const TRANSLATIONS = [
  "உங்களுக்கு என்ன பிரச்சனை, எப்போதிலிருந்து இருக்கிறது?",
  "मुझे 2 दिन से गले में दर्द और बुखार है।",
  "உங்களுக்கு ஏதாவது மருந்து ஒவ்வாமை இருக்கிறதா?",
  "हाँ, मुझे पेनिसिलिन से एलर्जी है। पूरे शरीर पर दाने निकल आए थे।",
];

const DRAFTED: RxFields = {
  ...emptyFields(),
  medicine_generic: "Amoxicillin",
  strength: "500 mg",
  form: "capsule",
  dose_qty: 1,
  schedule: { morning: true, afternoon: true, evening: false, night: true },
  food: "after",
  duration_days: 5,
  source_text: STORY.dictation,
};

/** A written example. The texts are by hand; the checks and the spoken sentence come from the real code. */
export function scriptedRun(): DemoRun {
  const allergy = toAllergy("Penicillin");
  const templates = TEMPLATES[STORY.patient.language];
  return {
    kind: "scripted",
    recordedAt: null,
    doctor: { name: STORY.doctor.name, language: STORY.doctor.language },
    patient: STORY.patient,
    turns: STORY.turns.map(({ speaker, text }, index) => ({
      speaker,
      source_text: text,
      translated_text: TRANSLATIONS[index] ?? "",
      back_translation: null,
      status: "passed",
      flags: [],
      spokenAudio: null,
      translatedAudio: null,
    })),
    allergy: { ...allergy, quote: "எனக்கு பென்சிலின் ஒவ்வாமை இருக்கிறது" },
    dictation: { transcript: STORY.dictation, text: STORY.dictation, corrections: [], degraded: null, audio: null },
    drafted: DRAFTED,
    draftedFlags: checkItem(DRAFTED, { others: [], allergies: [allergy], corrections: [] }).map(
      ({ code, severity, message }) => ({ code, severity, message }),
    ),
    approved: AZITHROMYCIN,
    instruction: (templates && buildInstruction(AZITHROMYCIN, templates)) ?? "",
    instructionAudio: null,
  };
}
