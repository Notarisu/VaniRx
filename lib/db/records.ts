import type { LanguageCode } from "@/lib/languages";
import type { AllergySuggestion } from "@/lib/rx/allergies";
import type { Allergy, RxFields, RxFlag } from "@/lib/rx/types";
import type { TranslationFlag } from "@/lib/talk/checks";

export interface DoctorRow {
  id: string;
  name: string;
  registration_number: string;
  specialty: string;
  language: LanguageCode;
}

export interface PatientRow {
  id: string;
  name: string;
  age: number | null;
  language: LanguageCode;
}

export interface EncounterRow {
  id: string;
  doctor_id: string;
  patient_id: string;
  consent_at: string | null;
  allergy_status: "unconfirmed" | "none_reported" | "listed";
  allergies: Allergy[];
  allergy_suggestions: AllergySuggestion[] | null;
  allergy_suggested_turns: number;
  share_token_hash: string | null;
  share_expires_at: string | null;
  created_at: string;
}

export interface TurnRow {
  id: string;
  encounter_id: string;
  speaker: "doctor" | "patient";
  phrase_id: string | null;
  source_language: LanguageCode;
  target_language: LanguageCode;
  source_text: string;
  translated_text: string | null;
  back_translation: string | null;
  status: "checking" | "passed" | "flagged";
  flags: TranslationFlag[];
}

export interface DictationRecord {
  transcript: string;
  text: string;
  corrections: { heard: string; wrote: string }[];
  degraded: string | null;
}

export interface PrescriptionRow {
  id: string;
  encounter_id: string;
  version: number;
  status: "draft" | "approved" | "superseded";
  dictations: DictationRecord[];
  advice_text: string | null;
  advice_translation: string | null;
  advice_back_translation: string | null;
  advice_status: "none" | "passed" | "flagged";
  advice_flags: TranslationFlag[];
  advice_approved_at: string | null;
  approved_at: string | null;
}

export interface ItemRow extends RxFields {
  id: string;
  prescription_id: string;
  flags: RxFlag[];
  approved_at: string | null;
}
