import { z } from "zod";
import type { LanguageCode } from "../languages";
import { callSarvam, SarvamError, type SarvamContext } from "./http";

export const MAX_TRANSLATE_CHARACTERS = 2000;

const responseSchema = z.object({ translated_text: z.string().min(1) });

export async function translateBack(
  ctx: SarvamContext,
  text: string,
  from: LanguageCode,
  to: LanguageCode,
): Promise<string> {
  if (text.length > MAX_TRANSLATE_CHARACTERS) {
    throw new SarvamError("rejected", "translate", undefined, "the text is too long to check");
  }
  const body = await callSarvam(ctx, {
    service: "translate",
    path: "/translate",
    timeoutMs: 30_000,
    body: {
      model: "sarvam-translate:v1",
      input: text,
      source_language_code: from,
      target_language_code: to,
      numerals_format: "international",
    },
  });
  const parsed = responseSchema.safeParse(body);
  if (!parsed.success) throw new SarvamError("unexpected", "translate");
  return parsed.data.translated_text;
}
