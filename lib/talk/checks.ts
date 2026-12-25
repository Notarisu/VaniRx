import { MEANING_THRESHOLD } from "@/lib/config";
import { languageName, type LanguageCode } from "@/lib/languages";
import { askYesNo } from "@/lib/sarvam/prism";
import type { SarvamContext } from "@/lib/sarvam/http";
import { numbersIn, sameNumbers } from "@/lib/text";

export interface TranslationFlag {
  code: "numbers" | "meaning" | "negation" | "start_stop" | "amounts" | "timing" | "body_side" | "unchecked";
  message: string;
}

const QUESTIONS = {
  meaning: "Do 'original' and 'returned' have the same medical meaning, with nothing important added, lost or changed?",
  negation:
    "Is every 'not', 'never', 'no' and 'do not' in 'original' also in 'returned', with none added? Answer yes if neither text has one.",
  start_stop:
    "Do 'original' and 'returned' agree on whether to start, continue, stop or avoid something? Answer yes if neither text mentions this.",
  amounts: "Are all amounts, doses and numbers the same in 'original' and 'returned'? Answer yes if neither text has any.",
  timing:
    "Are all times, durations, frequencies and before or after food instructions the same in 'original' and 'returned'? Answer yes if neither text has any.",
  body_side:
    "Are the body parts and sides, such as left or right, the same in 'original' and 'returned'? Answer yes if neither text mentions any.",
} as const;

const MESSAGES: Record<keyof typeof QUESTIONS, string> = {
  meaning: "The meaning may have changed.",
  negation: 'A "do not" or "no" may have been lost or added.',
  start_stop: "Starting or stopping something may have been mixed up.",
  amounts: "An amount may have changed.",
  timing: "A time, a duration or a food instruction may have changed.",
  body_side: "A body part or side may have changed.",
};

export function checkNumbers(texts: {
  transcript: string;
  source: string;
  translation: string;
  back: string;
}): TranslationFlag[] {
  const source = numbersIn(texts.source);
  const lostFromTranscript = numbersIn(texts.transcript).some((value) => !source.includes(value));
  if (!lostFromTranscript && sameNumbers(texts.source, texts.translation) && sameNumbers(texts.source, texts.back)) {
    return [];
  }
  return [{ code: "numbers", message: "The numbers do not match after translation." }];
}

export async function checkMeaning(
  ctx: SarvamContext,
  source: string,
  back: string,
  language: LanguageCode,
): Promise<TranslationFlag[]> {
  const answers = await askYesNo(
    ctx,
    { language: languageName(language), context: "One turn between a doctor and a patient", original: source, returned: back },
    QUESTIONS,
  );
  const failed = (Object.keys(QUESTIONS) as (keyof typeof QUESTIONS)[]).filter((id) => answers[id] < MEANING_THRESHOLD);
  const specific = failed.filter((id) => id !== "meaning");
  return (specific.length > 0 ? specific : failed).map((code) => ({ code, message: MESSAGES[code] }));
}
