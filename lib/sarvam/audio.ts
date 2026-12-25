import { MAX_CLIP_BYTES } from "../config";

const EXTENSIONS: Record<string, string> = {
  "audio/webm": "webm",
  "audio/mp4": "m4a",
  "audio/mpeg": "mp3",
  "audio/wav": "wav",
  "audio/ogg": "ogg",
};

/** Sarvam matches the plain MIME type, so `audio/webm;codecs=opus` has to lose its parameters. */
export function plainAudioType(type: string): string {
  const base = (type.split(";")[0] ?? "").trim().toLowerCase();
  if (base === "video/webm") return "audio/webm";
  if (base === "video/mp4" || base === "audio/x-m4a") return "audio/mp4";
  if (base === "audio/x-wav") return "audio/wav";
  return base;
}

export class AudioRejectedError extends Error {}

export function toUploadFile(clip: Blob): File {
  const type = plainAudioType(clip.type);
  const extension = EXTENSIONS[type];
  if (!extension) throw new AudioRejectedError("This browser records in a format the app cannot use.");
  if (clip.size === 0) throw new AudioRejectedError("The recording was empty. Try again.");
  if (clip.size > MAX_CLIP_BYTES) throw new AudioRejectedError("The recording is too large. Speak for a shorter time.");
  return new File([clip], `recording.${extension}`, { type });
}
