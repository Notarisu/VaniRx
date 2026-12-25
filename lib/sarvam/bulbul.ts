import { z } from "zod";
import { SPEECH_PACE, VOICES } from "../config";
import { bulbulSpeaks, type LanguageCode } from "../languages";
import { callSarvam, SarvamError, type SarvamContext } from "./http";

const MAX_SPEECH_CHARACTERS = 2500;

const responseSchema = z.object({ audios: z.array(z.string().min(1)).min(1) });

export function voiceFor(language: LanguageCode): string | null {
  return bulbulSpeaks(language) ? (VOICES[language] ?? null) : null;
}

export async function speak(
  ctx: SarvamContext,
  text: string,
  language: LanguageCode,
  voice = voiceFor(language),
): Promise<Buffer> {
  if (!voice) throw new SarvamError("rejected", "bulbul", undefined, "there is no voice for this language");
  if (text.length > MAX_SPEECH_CHARACTERS) {
    throw new SarvamError("rejected", "bulbul", undefined, "the text is too long to speak");
  }
  const body = await callSarvam(ctx, {
    service: "bulbul",
    path: "/text-to-speech",
    timeoutMs: 45_000,
    body: {
      model: "bulbul:v4-flash",
      text,
      language_code: language,
      speaker: voice,
      pace: SPEECH_PACE,
      output_audio_codec: "mp3",
      speech_sample_rate: 24000,
    },
  });
  const parsed = responseSchema.safeParse(body);
  if (!parsed.success) throw new SarvamError("unexpected", "bulbul");
  return Buffer.concat(parsed.data.audios.map((audio) => Buffer.from(audio, "base64")));
}
