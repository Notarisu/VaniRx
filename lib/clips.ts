import { createHash } from "node:crypto";
import { AUDIO_BUCKET, unwrap } from "@/lib/db/client";
import type { LanguageCode } from "@/lib/languages";
import { speak, voiceFor } from "@/lib/sarvam/bulbul";
import type { Live } from "@/lib/server/context";
import { UserError } from "@/lib/server/context";

export interface ClipRequest {
  text: string;
  language: LanguageCode;
  kind: "instruction" | "phrase";
  visitId: string | null;
}

export function clipHash(text: string, language: LanguageCode, voice: string): string {
  return createHash("sha256").update(JSON.stringify([text, language, voice])).digest("hex");
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Makes sure one stored clip exists for this exact text, language and voice. Returns its path. */
export async function ensureClip({ db, sarvam }: Pick<Live, "db" | "sarvam">, clip: ClipRequest): Promise<string> {
  const voice = voiceFor(clip.language);
  if (!voice) throw new UserError(400, "There is no voice for this language.");
  const hash = clipHash(clip.text, clip.language, voice);
  const path = `${hash}.mp3`;

  for (let attempt = 0; attempt < 20; attempt += 1) {
    const state = unwrap<string>(
      await db.rpc("claim_clip", {
        p_hash: hash,
        p_kind: clip.kind,
        p_language: clip.language,
        p_voice: voice,
        p_encounter: clip.visitId,
      }),
    );
    if (state === "ready") return path;
    if (state === "claimed") {
      try {
        const audio = await speak(sarvam, clip.text, clip.language, voice);
        unwrap(await db.storage.from(AUDIO_BUCKET).upload(path, audio, { contentType: "audio/mpeg", upsert: true }));
        unwrap(await db.from("patient_audio").update({ storage_path: path }).eq("cache_hash", hash));
        return path;
      } catch (error) {
        await db.from("patient_audio").delete().eq("cache_hash", hash).is("storage_path", null);
        throw error;
      }
    }
    await wait(500);
  }
  throw new UserError(503, "The audio is still being made. Try again in a moment.");
}

export async function readClip({ db }: Pick<Live, "db">, text: string, language: LanguageCode): Promise<Blob | null> {
  const voice = voiceFor(language);
  if (!voice) return null;
  const rows = unwrap<{ storage_path: string | null }[]>(
    await db.from("patient_audio").select("storage_path").eq("cache_hash", clipHash(text, language, voice)).limit(1),
  );
  const path = rows[0]?.storage_path;
  if (!path) return null;
  const { data } = await db.storage.from(AUDIO_BUCKET).download(path);
  return data;
}
