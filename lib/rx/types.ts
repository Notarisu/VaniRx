import { z } from "zod";

export const FORMS = [
  "tablet", "capsule", "syrup", "suspension", "sachet", "inhaler", "eye drops", "nasal spray",
  "cream", "ointment", "gel", "injection",
] as const;
export type Form = (typeof FORMS)[number];

export const TIMES = ["morning", "afternoon", "evening", "night"] as const;
export type Time = (typeof TIMES)[number];

export const FOODS = ["before", "after", "with", "any"] as const;
export type Food = (typeof FOODS)[number];

export const scheduleSchema = z.strictObject({
  morning: z.boolean(),
  afternoon: z.boolean(),
  evening: z.boolean(),
  night: z.boolean(),
});
export type Schedule = z.infer<typeof scheduleSchema>;

const optionalText = (max: number) =>
  z
    .string()
    .max(max)
    .transform((value) => value.trim() || null)
    .nullable();

export const rxFieldsSchema = z.strictObject({
  medicine_generic: optionalText(120),
  brand: optionalText(120),
  strength: optionalText(60),
  form: z.enum(FORMS).nullable(),
  dose_qty: z.number().positive().max(1000).nullable(),
  schedule: scheduleSchema,
  food: z.enum(FOODS).nullable(),
  duration_days: z.number().int().positive().max(365).nullable(),
  as_needed: z.boolean(),
  as_needed_reason: optionalText(120),
  source_text: optionalText(600),
});
export type RxFields = z.infer<typeof rxFieldsSchema>;

export type FlagSeverity = "block" | "warn";

export type FlagCode =
  | "missing"
  | "not_in_list"
  | "strength_unknown"
  | "form_unknown"
  | "duplicate"
  | "allergy"
  | "allergy_unchecked"
  | "lookalike"
  | "name_corrected"
  | "not_daily"
  | "no_audio";

export interface RxFlag {
  code: FlagCode;
  severity: FlagSeverity;
  message: string;
  field?: keyof RxFields;
  /** Set only on an allergy flag that the doctor has knowingly overridden. */
  override_reason?: string;
}

export interface Allergy {
  label: string;
  /** An allergy class or a medicine from the list. Null when the app cannot check it. */
  matches: string | null;
}

export const emptySchedule = (): Schedule => ({ morning: false, afternoon: false, evening: false, night: false });

export const emptyFields = (): RxFields => ({
  medicine_generic: null,
  brand: null,
  strength: null,
  form: null,
  dose_qty: null,
  schedule: emptySchedule(),
  food: null,
  duration_days: null,
  as_needed: false,
  as_needed_reason: null,
  source_text: null,
});

export const chosenTimes = (schedule: Schedule): Time[] => TIMES.filter((time) => schedule[time]);
