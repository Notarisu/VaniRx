import type { LanguageCode } from "@/lib/languages";
import { bn } from "./bn";
import { en } from "./en";
import { hi } from "./hi";
import { ta } from "./ta";
import type { LanguageTemplates } from "./types";

export const TEMPLATES: Partial<Record<LanguageCode, LanguageTemplates>> = {
  "en-IN": en,
  "hi-IN": hi,
  "ta-IN": ta,
  "bn-IN": bn,
};
