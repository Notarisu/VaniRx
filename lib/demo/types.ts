import { z } from "zod";
import { LANGUAGES, type LanguageCode } from "@/lib/languages";
import { rxFieldsSchema } from "@/lib/rx/types";

const language = z.enum(Object.keys(LANGUAGES) as [LanguageCode]);
const audio = z.string().startsWith("/demo/").nullable();

const flag = z.object({ code: z.string(), severity: z.enum(["block", "warn"]), message: z.string() });

export const demoRunSchema = z.strictObject({
  kind: z.enum(["scripted", "recorded"]),
  recordedAt: z.string().nullable(),
  doctor: z.strictObject({ name: z.string(), language }),
  patient: z.strictObject({ name: z.string(), language }),
  turns: z.array(
    z.strictObject({
      speaker: z.enum(["doctor", "patient"]),
      source_text: z.string(),
      translated_text: z.string(),
      back_translation: z.string().nullable(),
      status: z.enum(["passed", "flagged"]),
      flags: z.array(
        z.strictObject({
          code: z.enum(["numbers", "meaning", "negation", "start_stop", "amounts", "timing", "body_side", "unchecked"]),
          message: z.string(),
        }),
      ),
      spokenAudio: audio,
      translatedAudio: audio,
    }),
  ),
  allergy: z.strictObject({ label: z.string(), matches: z.string().nullable(), quote: z.string() }),
  dictation: z.strictObject({
    transcript: z.string(),
    text: z.string(),
    corrections: z.array(z.strictObject({ heard: z.string(), wrote: z.string() })),
    degraded: z.string().nullable(),
    audio,
  }),
  drafted: rxFieldsSchema,
  draftedFlags: z.array(flag),
  approved: rxFieldsSchema,
  instruction: z.string(),
  instructionAudio: audio,
});

export type DemoRun = z.infer<typeof demoRunSchema>;
