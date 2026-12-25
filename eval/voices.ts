import { createHash } from "node:crypto";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { SPEECH_PACE } from "@/lib/config";
import type { LanguageCode } from "@/lib/languages";
import { speak, voiceFor } from "@/lib/sarvam/bulbul";
import type { SarvamContext } from "@/lib/sarvam/http";

const TYPES: Record<string, string> = {
  ".wav": "audio/wav",
  ".mp3": "audio/mpeg",
  ".m4a": "audio/mp4",
  ".webm": "audio/webm",
  ".ogg": "audio/ogg",
};

export interface Clip {
  audio: Blob;
  synthetic: boolean;
}

export type ClipSource = (id: string, text: string, language: LanguageCode) => Promise<Clip>;

/** A real recording named after the case wins. Otherwise Bulbul speaks the text once and the file is reused. */
export function clipSource(ctx: SarvamContext, recordings: string, cache: string): ClipSource {
  return async (id, text, language) => {
    const files = await readdir(recordings).catch(() => [] as string[]);
    const real = files.find((file) => path.parse(file).name === id && path.extname(file).toLowerCase() in TYPES);
    if (real) {
      const type = TYPES[path.extname(real).toLowerCase()];
      return { audio: new Blob([new Uint8Array(await readFile(path.join(recordings, real)))], { type }), synthetic: false };
    }
    const hash = createHash("sha256").update(JSON.stringify([text, language, voiceFor(language), SPEECH_PACE])).digest("hex");
    const file = path.join(cache, `${hash}.mp3`);
    let bytes: Buffer | null = await readFile(file).catch(() => null);
    if (!bytes) {
      bytes = await speak(ctx, text, language);
      await mkdir(cache, { recursive: true });
      await writeFile(file, bytes);
    }
    return { audio: new Blob([new Uint8Array(bytes)], { type: "audio/mpeg" }), synthetic: true };
  };
}
