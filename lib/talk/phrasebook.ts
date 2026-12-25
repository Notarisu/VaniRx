import { z } from "zod";
import bn from "@/data/phrasebook/bn-IN.json";
import en from "@/data/phrasebook/en-IN.json";
import hi from "@/data/phrasebook/hi-IN.json";
import ta from "@/data/phrasebook/ta-IN.json";
import type { LanguageCode } from "@/lib/languages";

export const PHRASE_GROUPS = {
  main: "Main problem",
  pain: "Pain",
  fever: "Fever and breathing",
  stomach: "Stomach and urine",
  history: "Allergies and history",
} as const;

const phraseSchema = z.strictObject({
  id: z.string(),
  group: z.enum(Object.keys(PHRASE_GROUPS) as [keyof typeof PHRASE_GROUPS]),
  text: z.string().min(1),
  reviewed: z.boolean(),
});

export type Phrase = z.infer<typeof phraseSchema>;

const parse = (data: unknown): Phrase[] => z.array(phraseSchema).parse(data);

export const PHRASEBOOK: Partial<Record<LanguageCode, readonly Phrase[]>> = {
  "en-IN": parse(en),
  "hi-IN": parse(hi),
  "ta-IN": parse(ta),
  "bn-IN": parse(bn),
};

export const phraseText = (language: LanguageCode, id: string): string | null =>
  PHRASEBOOK[language]?.find((phrase) => phrase.id === id)?.text ?? null;
