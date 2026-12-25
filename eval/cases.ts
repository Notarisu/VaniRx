import { z } from "zod";
import { LANGUAGES, type LanguageCode } from "@/lib/languages";
import { TIMES } from "@/lib/rx/types";
import dictations from "./cases/dictations.json";
import risky from "./cases/risky-sentences.json";

const language = z.enum(Object.keys(LANGUAGES) as [LanguageCode]);

const dictationSchema = z.strictObject({
  id: z.string(),
  language,
  specialty: z.string(),
  text: z.string(),
  expected: z
    .array(z.strictObject({ medicine: z.string(), strength: z.string().nullable(), times: z.array(z.enum(TIMES)) }))
    .min(1),
});

const riskySchema = z.strictObject({
  id: z.string(),
  kind: z.enum(["negation", "start_stop", "numbers", "body_side"]),
  from: language,
  to: language,
  text: z.string(),
  /** The same sentence with a dangerous mistake in it. The checks must flag it. */
  altered: z.string(),
});

export type DictationCase = z.infer<typeof dictationSchema>;
export type RiskyCase = z.infer<typeof riskySchema>;

export const DICTATIONS: readonly DictationCase[] = z.array(dictationSchema).parse(dictations);
export const RISKY_SENTENCES: readonly RiskyCase[] = z.array(riskySchema).parse(risky);
