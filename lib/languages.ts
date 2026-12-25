export const LANGUAGES = {
  "en-IN": { name: "English", nativeName: "English" },
  "hi-IN": { name: "Hindi", nativeName: "हिन्दी" },
  "ta-IN": { name: "Tamil", nativeName: "தமிழ்" },
  "bn-IN": { name: "Bengali", nativeName: "বাংলা" },
  "gu-IN": { name: "Gujarati", nativeName: "ગુજરાતી" },
  "kn-IN": { name: "Kannada", nativeName: "ಕನ್ನಡ" },
  "ml-IN": { name: "Malayalam", nativeName: "മലയാളം" },
  "mr-IN": { name: "Marathi", nativeName: "मराठी" },
  "od-IN": { name: "Odia", nativeName: "ଓଡ଼ିଆ" },
  "pa-IN": { name: "Punjabi", nativeName: "ਪੰਜਾਬੀ" },
  "te-IN": { name: "Telugu", nativeName: "తెలుగు" },
  "as-IN": { name: "Assamese", nativeName: "অসমীয়া" },
  "ur-IN": { name: "Urdu", nativeName: "اردو" },
  "ne-IN": { name: "Nepali", nativeName: "नेपाली" },
  "kok-IN": { name: "Konkani", nativeName: "कोंकणी" },
  "mai-IN": { name: "Maithili", nativeName: "मैथिली" },
} as const;

export type LanguageCode = keyof typeof LANGUAGES;

const BULBUL_LANGUAGES: readonly LanguageCode[] = [
  "bn-IN", "en-IN", "gu-IN", "hi-IN", "kn-IN", "ml-IN", "mr-IN", "od-IN", "pa-IN", "ta-IN", "te-IN",
];

export const isLanguageCode = (value: string): value is LanguageCode => value in LANGUAGES;

export const languageName = (code: LanguageCode): string => LANGUAGES[code].name;

export const bulbulSpeaks = (code: LanguageCode): boolean => BULBUL_LANGUAGES.includes(code);

/** Dictate is the one Sarvam endpoint used here that calls Odia `or-IN`. */
export const toDictateLanguage = (code: LanguageCode): string => (code === "od-IN" ? "or-IN" : code);
