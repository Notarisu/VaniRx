import type { LanguageCode } from "@/lib/languages";
import type { ReasonId } from "@/lib/rx/reasons";
import type { Food, Time } from "@/lib/rx/types";

export const SPEAKABLE_FORMS = ["tablet", "capsule", "syrup", "suspension", "sachet", "inhaler"] as const;
export type SpeakableForm = (typeof SPEAKABLE_FORMS)[number];

export type StrengthUnit = "mg" | "mcg" | "g" | "ml" | "IU" | "%";

export interface Quantity {
  amount: number;
  unit: StrengthUnit;
}

export interface SpokenLine {
  medicine: string;
  strength: string;
  /** The amount for one dose, already in words, for example "one tablet". */
  dose: string;
  inhaled: boolean;
  times: Time[];
  food: Food | null;
  /** The number of days in words, or null for an as-needed medicine with no end date. */
  days: { count: number; words: string } | null;
  reason: ReasonId | null;
}

export interface PatientText {
  consent: string;
  title: string;
  forPatient: (name: string) => string;
  playAll: string;
  stop: string;
  listen: string;
  playing: string;
  audioFailed: string;
  askDoctor: string;
  draftWording: string;
  notice: string;
  advice: string;
  times: Record<Time, string>;
  print: string;
}

export interface LanguageTemplates {
  language: LanguageCode;
  /** Change to true only after a fluent speaker has checked every sentence in the file. */
  reviewed: boolean;
  /** Whole numbers and decimals in words. Null when the file has no wording for the number. */
  number: (value: number) => string | null;
  joinName: string;
  unit: Record<StrengthUnit, string>;
  /** For example "120 mg in every 5 ml". */
  concentration: (amount: string, volume: string) => string;
  dose: (form: SpeakableForm, quantity: number) => string | null;
  sentence: (line: SpokenLine) => string;
  patient: PatientText;
}
