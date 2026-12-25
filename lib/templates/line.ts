import { saysNotDaily } from "@/lib/rx/frequency";
import { findReason } from "@/lib/rx/reasons";
import { chosenTimes, type RxFields } from "@/lib/rx/types";
import { SPEAKABLE_FORMS, type LanguageTemplates, type Quantity, type SpeakableForm, type SpokenLine, type StrengthUnit } from "./types";

const DOSES: Record<SpeakableForm, (quantity: number) => boolean> = {
  tablet: (q) => [0.5, 1, 1.5, 2, 2.5, 3, 4].includes(q),
  capsule: (q) => [1, 2, 3, 4].includes(q),
  sachet: (q) => [1, 2].includes(q),
  inhaler: (q) => [1, 2, 3, 4].includes(q),
  syrup: (q) => q <= 30 && Number.isInteger(q * 2),
  suspension: (q) => q <= 30 && Number.isInteger(q * 2),
};

/** Every template file has words for whole numbers below this. */
const LARGEST_SPOKEN_NUMBER = 1999;

const QUANTITY = /^(\d+(?:\.\d+)?) (mg|mcg|g|ml|IU)$|^(\d+(?:\.\d+)?)(%)$/;

function parseQuantity(text: string): Quantity | null {
  const match = QUANTITY.exec(text.trim());
  if (!match) return null;
  const amount = Number(match[1] ?? match[3]);
  if (amount > LARGEST_SPOKEN_NUMBER) return null;
  return { amount, unit: (match[2] ?? match[4]) as StrengthUnit };
}

interface ParsedStrength {
  parts: Quantity[];
  per: Quantity | null;
}

export function parseStrength(text: string): ParsedStrength | null {
  const [amounts = "", per, extra] = text.split("/");
  if (extra !== undefined) return null;
  const parts = amounts.split(" + ").map(parseQuantity);
  const volume = per === undefined ? null : parseQuantity(per);
  if (parts.some((part) => part === null) || (per !== undefined && volume?.unit !== "ml")) return null;
  return { parts: parts as Quantity[], per: volume };
}

const isSpeakable = (form: RxFields["form"]): form is SpeakableForm =>
  (SPEAKABLE_FORMS as readonly (string | null)[]).includes(form);

export interface FittedLine {
  form: SpeakableForm;
  dose: number;
  strength: ParsedStrength;
}

/** The single rule for whether a line can be spoken, shared by every language. */
export function fitLine(item: RxFields): FittedLine | null {
  const { form, dose_qty: dose, strength, medicine_generic: medicine } = item;
  if (!medicine || !strength || !isSpeakable(form) || dose === null || !DOSES[form](dose)) return null;
  if (saysNotDaily(item.source_text)) return null;
  const parsed = parseStrength(strength);
  if (!parsed) return null;
  if (item.as_needed ? !findReason(item.as_needed_reason) : chosenTimes(item.schedule).length === 0) return null;
  if (!item.as_needed && item.duration_days === null) return null;
  if (form !== "inhaler" && item.food === null) return null;
  return { form, dose, strength: parsed };
}

export const fitsTemplate = (item: RxFields): boolean => fitLine(item) !== null;

function strengthInWords(strength: ParsedStrength, t: LanguageTemplates): string | null {
  const say = ({ amount, unit }: Quantity) => {
    const words = t.number(amount);
    return words === null ? null : `${words} ${t.unit[unit]}`;
  };
  const parts = strength.parts.map(say);
  if (parts.includes(null)) return null;
  const amount = parts.join(` ${t.joinName} `);
  if (!strength.per) return amount;
  const volume = say(strength.per);
  return volume === null ? null : t.concentration(amount, volume);
}

/** Builds the only dosage sentence a patient ever hears. Null means the line must not be spoken. */
export function buildInstruction(item: RxFields, t: LanguageTemplates): string | null {
  const fitted = fitLine(item);
  if (!fitted || !item.medicine_generic) return null;
  const strength = strengthInWords(fitted.strength, t);
  const dose = t.dose(fitted.form, fitted.dose);
  const dayWords = item.duration_days === null ? null : t.number(item.duration_days);
  if (strength === null || dose === null || (item.duration_days !== null && dayWords === null)) return null;
  const line: SpokenLine = {
    medicine: item.medicine_generic.replaceAll(" + ", ` ${t.joinName} `),
    strength,
    dose,
    inhaled: fitted.form === "inhaler",
    times: chosenTimes(item.schedule),
    food: item.food,
    days: item.duration_days === null || dayWords === null ? null : { count: item.duration_days, words: dayWords },
    reason: item.as_needed ? findReason(item.as_needed_reason) : null,
  };
  return t.sentence(line);
}
