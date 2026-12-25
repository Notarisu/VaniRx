const NOT_DAILY = [
  String.raw`\b(?:once|twice|times?) (?:in )?(?:a|per|every) (?:week|month)\b`,
  String.raw`\b(?:weekly|monthly|fortnightly|per week|alternate days?)\b`,
  String.raw`\bevery (?:week|month|other day|alternate day|second day|third day|sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b`,
  "(?:हफ़्ते|हफ्ते|सप्ताह|महीने) में",
  "हर (?:हफ़्ते|हफ्ते|सप्ताह|महीने|दूसरे दिन|तीसरे दिन)",
  "एक दिन छोड़",
  String.raw`\bhafte (?:mein|me)\b`,
];

const pattern = new RegExp(NOT_DAILY.join("|").normalize("NFC"), "iu");

/** The form only holds daily times, so "once a week" must never turn into "every morning". */
export const saysNotDaily = (text: string | null): boolean => text !== null && pattern.test(text.normalize("NFC"));
