import type { LanguageCode } from "@/lib/languages";
import { REASON_IDS, findReason } from "@/lib/rx/reasons";
import { chosenTimes, FOODS, TIMES, type RxFields } from "@/lib/rx/types";
import { fitLine } from "@/lib/templates/line";

export interface RecordedLanguage {
  language: LanguageCode;
  reviewed: boolean;
  phrases: Record<string, { file: string; text: string }>;
}

const DOSES = {
  tablet: [0.5, 1, 1.5, 2],
  capsule: [1, 2],
  ml: [2.5, 5, 7.5, 10, 15],
  sachet: [1],
  puff: [1, 2],
};
const DAYS = [1, 2, 3, 4, 5, 6, 7, 10, 14, 15, 21, 28, 30, 60, 90];

export const REQUIRED_PHRASES: readonly string[] = [
  ...Object.entries(DOSES).flatMap(([unit, amounts]) => amounts.map((amount) => `dose.${unit}.${amount}`)),
  ...TIMES.map((time) => `time.${time}`),
  ...FOODS.map((food) => `food.${food}`),
  ...REASON_IDS.map((reason) => `reason.${reason}`),
  ...DAYS.map((days) => `days.${days}`),
];

const DOSE_UNITS = { tablet: "tablet", capsule: "capsule", syrup: "ml", suspension: "ml", sachet: "sachet", inhaler: "puff" };

/** The recordings to play for one line, in order. Null when any part of the line has no recording. */
export function recordedPhrases(item: RxFields, recorded: RecordedLanguage): { text: string; files: string[] } | null {
  const fitted = fitLine(item);
  if (!fitted) return null;
  const ids = [
    ...(item.as_needed ? [`reason.${findReason(item.as_needed_reason)}`] : []),
    ...chosenTimes(item.schedule).map((time) => `time.${time}`),
    `dose.${DOSE_UNITS[fitted.form]}.${fitted.dose}`,
    ...(item.food ? [`food.${item.food}`] : []),
    ...(item.duration_days === null ? [] : [`days.${item.duration_days}`]),
  ];
  const phrases = ids.map((id) => recorded.phrases[id]);
  if (phrases.some((phrase) => phrase === undefined)) return null;
  return {
    text: phrases.map((phrase) => phrase?.text).join(", "),
    files: phrases.map((phrase) => `/recordings/${recorded.language}/${phrase?.file}`),
  };
}
