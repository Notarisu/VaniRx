import type { LanguageCode } from "@/lib/languages";
import { emptyFields, emptySchedule, type RxFields } from "@/lib/rx/types";

/** The invented visit that both the scripted walkthrough and `npm run make-demo` follow. */
export const STORY = {
  doctor: { name: "Dr. Asha Verma", language: "hi-IN" as LanguageCode, specialty: "general" },
  patient: { name: "Meena", language: "ta-IN" as LanguageCode },
  turns: [
    { speaker: "doctor", text: "आपको क्या तकलीफ़ है, और कब से है?" },
    { speaker: "patient", text: "எனக்கு 2 நாளாக தொண்டை வலியும் காய்ச்சலும் இருக்கிறது." },
    { speaker: "doctor", text: "क्या आपको किसी दवा से एलर्जी है?" },
    { speaker: "patient", text: "ஆமாம், எனக்கு பென்சிலின் ஒவ்வாமை இருக்கிறது. உடம்பெல்லாம் தடிப்பு வந்தது." },
  ],
  dictation: "Amoxicillin 500 mg capsule, 1 capsule सुबह, दोपहर और रात, खाने के बाद, 5 दिन तक।",
} as const;

/** What the doctor chooses after the allergy warning. */
export const AZITHROMYCIN: RxFields = {
  ...emptyFields(),
  medicine_generic: "Azithromycin",
  strength: "500 mg",
  form: "tablet",
  dose_qty: 1,
  schedule: { ...emptySchedule(), morning: true },
  food: "after",
  duration_days: 3,
};
