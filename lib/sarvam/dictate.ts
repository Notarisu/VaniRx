import { z } from "zod";
import { toDictateLanguage, type LanguageCode } from "../languages";
import { toUploadFile } from "./audio";
import { callSarvam, SarvamError, type SarvamContext } from "./http";

export interface VocabularyEntry {
  word: string;
  sounds_like?: string[];
  description?: string;
}

const responseSchema = z.object({
  transcript: z.string(),
  text: z.string(),
  corrections: z.array(z.object({ heard: z.string(), wrote: z.string() })).nullish(),
  degraded: z.string().nullish(),
});

export interface DictationResult {
  transcript: string;
  text: string;
  corrections: { heard: string; wrote: string }[];
  degraded: string | null;
}

export async function dictate(
  ctx: SarvamContext,
  clip: Blob,
  language: LanguageCode,
  vocabulary: VocabularyEntry[],
): Promise<DictationResult> {
  const form = new FormData();
  form.set("file", toUploadFile(clip));
  form.set("language_code", toDictateLanguage(language));
  // codemix keeps medicine names in Latin letters inside Hindi speech, so they match the medicine list.
  form.set("mode", "codemix");
  if (vocabulary.length > 0) form.set("vocabulary", JSON.stringify(vocabulary));
  const body = await callSarvam(ctx, { service: "dictate", path: "/v2/dictate", timeoutMs: 50_000, body: form });
  const parsed = responseSchema.safeParse(body);
  if (!parsed.success) throw new SarvamError("unexpected", "dictate");
  const { transcript, text, corrections, degraded } = parsed.data;
  return { transcript, text, corrections: corrections ?? [], degraded: degraded ?? null };
}
