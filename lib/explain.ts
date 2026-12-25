import type { LanguageCode } from "@/lib/languages";
import { recordedPhrases, type RecordedLanguage } from "@/lib/recorded-lines";
import type { RxFields } from "@/lib/rx/types";
import { TEMPLATES } from "@/lib/templates";
import { buildInstruction } from "@/lib/templates/line";

export type Explanation =
  | { kind: "synthetic"; text: string }
  | { kind: "recorded"; text: string; files: string[] }
  /** The line does not fit a template, so the patient reads the doctor's words and gets no audio. */
  | { kind: "original"; text: string };

export function explainLine(item: RxFields, language: LanguageCode, recorded: RecordedLanguage | null): Explanation {
  if (recorded) {
    const phrases = recordedPhrases(item, recorded);
    if (phrases) return { kind: "recorded", ...phrases };
  } else {
    const templates = TEMPLATES[language];
    const text = templates ? buildInstruction(item, templates) : null;
    if (text) return { kind: "synthetic", text };
  }
  return { kind: "original", text: item.source_text ?? "" };
}
