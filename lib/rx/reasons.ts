export const REASONS = {
  fever: { label: "Fever", words: ["fever", "बुखार", "bukhar"] },
  pain: { label: "Pain", words: ["pain", "दर्द", "dard", "body ache"] },
  headache: { label: "Headache", words: ["headache", "सिरदर्द", "सिर दर्द", "sir dard"] },
  stomach_pain: { label: "Stomach pain", words: ["stomach pain", "stomach ache", "abdominal pain", "पेट दर्द", "पेट में दर्द"] },
  cough: { label: "Cough", words: ["cough", "खाँसी", "खांसी", "khansi"] },
  runny_nose: { label: "Runny nose", words: ["runny nose", "नाक बहना", "नाक बहने"] },
  vomiting: { label: "Vomiting", words: ["vomiting", "उल्टी", "ulti"] },
  acidity: { label: "Acidity", words: ["acidity", "heartburn", "एसिडिटी"] },
  loose_motions: { label: "Loose motions", words: ["loose motions", "loose motion", "diarrhoea", "diarrhea", "दस्त"] },
  itching: { label: "Itching", words: ["itching", "खुजली", "khujli"] },
  breathlessness: { label: "Breathlessness", words: ["breathlessness", "shortness of breath", "साँस फूलना", "सांस फूलना"] },
  dizziness: { label: "Dizziness", words: ["dizziness", "चक्कर", "चक्कर आना"] },
} as const;

export type ReasonId = keyof typeof REASONS;

export const REASON_IDS = Object.keys(REASONS) as ReasonId[];

/** Exact match only. Anything else stays as the doctor's own words and gets no audio. */
export function findReason(text: string | null): ReasonId | null {
  const wanted = text?.normalize("NFC").trim().toLowerCase();
  if (!wanted) return null;
  return (
    REASON_IDS.find(
      (id) => REASONS[id].label.toLowerCase() === wanted || REASONS[id].words.some((word) => word.normalize("NFC") === wanted),
    ) ?? null
  );
}
