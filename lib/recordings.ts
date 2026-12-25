import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { bulbulSpeaks, isLanguageCode, type LanguageCode } from "@/lib/languages";
import { REQUIRED_PHRASES, type RecordedLanguage } from "@/lib/recorded-lines";

const manifestSchema = z.strictObject({
  reviewed: z.boolean(),
  phrases: z.record(z.string(), z.strictObject({ file: z.string().regex(/^[\w-]+\.(?:mp3|m4a|wav)$/), text: z.string().min(1) })),
});

const ROOT = path.join(process.cwd(), "public", "recordings");

export function readRecordedLanguage(language: LanguageCode, root = ROOT): RecordedLanguage | null {
  const folder = path.join(/*turbopackIgnore: true*/ root, language);
  const manifestPath = path.join(folder, "manifest.json");
  if (!existsSync(/*turbopackIgnore: true*/ manifestPath)) return null;
  let json: unknown;
  try {
    json = JSON.parse(readFileSync(/*turbopackIgnore: true*/ manifestPath, "utf8"));
  } catch {
    return null;
  }
  const manifest = manifestSchema.safeParse(json);
  if (!manifest.success) return null;
  const { phrases, reviewed } = manifest.data;
  const complete = REQUIRED_PHRASES.every((id) => {
    const phrase = phrases[id];
    return phrase !== undefined && existsSync(/*turbopackIgnore: true*/ path.join(/*turbopackIgnore: true*/ folder, phrase.file));
  });
  return complete ? { language, reviewed, phrases } : null;
}

/** Languages that Bulbul cannot speak, but for which every recording exists. */
export function recordedLanguages(root = ROOT): LanguageCode[] {
  if (!existsSync(/*turbopackIgnore: true*/ root)) return [];
  return readdirSync(/*turbopackIgnore: true*/ root)
    .filter(isLanguageCode)
    .filter((language) => !bulbulSpeaks(language) && readRecordedLanguage(language, root) !== null);
}
