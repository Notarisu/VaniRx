import type { LanguageCode } from "./languages";

export const APP_NAME = "VaniRx";
export const TAGLINE = "Prescriptions your patients can hear.";
export const PROTOTYPE_NOTICE = "Prototype. Not for clinical use.";

export const DOCTOR_LANGUAGES: readonly LanguageCode[] = ["en-IN", "hi-IN"];
export const PATIENT_LANGUAGES: readonly LanguageCode[] = ["hi-IN", "ta-IN", "bn-IN"];

/** Every Prism answer must reach this probability of "yes, the meaning is the same". */
export const MEANING_THRESHOLD = 0.8;

/** Bulbul v4 speaker IDs. A language without an entry here has no synthetic voice. */
export const VOICES: Partial<Record<LanguageCode, string>> = {
  "en-IN": "ritu_en_medical",
  "hi-IN": "ritu_hi_medical",
  "ta-IN": "gokul_ta_narration",
  "bn-IN": "roopa_bn_conversational",
};

/** Slightly slower than normal speech, because patients are listening for instructions. */
export const SPEECH_PACE = 0.9;

export const PATIENT_LINK_DAYS = 30;
export const SESSION_HOURS = 12;
export const MAX_LOGIN_ATTEMPTS = 5;

export const SPLIT_AFTER_SECONDS = 22;
export const SPLIT_LATEST_SECONDS = 28;
export const MAX_TALK_CLIPS = 4;
export const MAX_DICTATION_CLIPS = 6;
export const MAX_CLIP_BYTES = 10_000_000;
/** Vercel rejects request bodies above 4.5 MB. */
export const MAX_UPLOAD_BYTES = 4_400_000;

export const VOCABULARY_LIMIT = 80;
