import { z } from "zod";
import type { LanguageCode } from "../languages";
import { toUploadFile } from "./audio";
import { callSarvam, SarvamError, type SarvamContext } from "./http";

const responseSchema = z.object({ transcript: z.string() });

export async function transcribe(ctx: SarvamContext, clip: Blob, language: LanguageCode): Promise<string> {
  const form = new FormData();
  form.set("file", toUploadFile(clip));
  form.set("model", "saaras:v4");
  form.set("mode", "transcribe");
  form.set("language_code", language);
  const body = await callSarvam(ctx, { service: "saaras", path: "/speech-to-text", timeoutMs: 30_000, body: form });
  const parsed = responseSchema.safeParse(body);
  if (!parsed.success) throw new SarvamError("unexpected", "saaras");
  return parsed.data.transcript.trim();
}
