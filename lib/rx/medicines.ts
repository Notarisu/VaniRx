import { z } from "zod";
import data from "@/data/medicines.json";
import { FORMS, type Form } from "./types";

const medicineSchema = z.strictObject({
  generic: z.string().min(1),
  brands: z.array(z.string().min(1)),
  forms: z.array(z.strictObject({ form: z.enum(FORMS), strengths: z.array(z.string().min(1)).min(1) })).min(1),
  allergy_classes: z.array(z.string().min(1)),
  lookalikes: z.array(z.string().min(1)),
  specialties: z.array(z.string().min(1)).min(1),
});

export type Medicine = z.infer<typeof medicineSchema>;

export const MEDICINES: readonly Medicine[] = z.array(medicineSchema).max(150).parse(data);

export const SPECIALTIES = [...new Set(MEDICINES.flatMap((medicine) => medicine.specialties))].sort();
export const ALLERGY_CLASSES = [...new Set(MEDICINES.flatMap((medicine) => medicine.allergy_classes))].sort();

const key = (text: string) => text.normalize("NFC").trim().toLowerCase().replace(/\s+/g, " ");

const byName = new Map<string, { medicine: Medicine; brand: string | null }>();
for (const medicine of MEDICINES) {
  byName.set(key(medicine.generic), { medicine, brand: null });
  for (const brand of medicine.brands) byName.set(key(brand), { medicine, brand });
}

export interface MedicineMatch {
  medicine: Medicine;
  brand: string | null;
}

/** Exact match on a generic or brand name, ignoring case. Never a near match. */
export function findMedicine(name: string | null): MedicineMatch | null {
  return name ? (byName.get(key(name)) ?? null) : null;
}

function editDistance(a: string, b: string): number {
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    const current = [i];
    for (let j = 1; j <= b.length; j += 1) {
      current[j] = Math.min(
        (previous[j] ?? 0) + 1,
        (current[j - 1] ?? 0) + 1,
        (previous[j - 1] ?? 0) + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    }
    previous = current;
  }
  return previous[b.length] ?? 0;
}

const CONTAINS = 1.5;

/** A generic beats its own brand when both fit, so a brand is never added that the doctor did not type. */
function similarity(query: string, name: string, isGeneric: boolean): number {
  const bonus = (isGeneric ? 0.2 : 0.1) - name.length / 1000;
  if (name.startsWith(query)) return CONTAINS + 0.5 + bonus;
  if (name.includes(query)) return CONTAINS + bonus;
  return 1 - editDistance(query, name) / Math.max(query.length, name.length);
}

/** Ranks the list by closeness to the query. The doctor always makes the choice. */
export function searchMedicines(query: string, limit: number, minimum = 0): MedicineMatch[] {
  const wanted = key(query);
  if (!wanted) return [];
  const best = new Map<string, { match: MedicineMatch; score: number }>();
  for (const [name, match] of byName) {
    const score = similarity(wanted, name, match.brand === null);
    const known = best.get(match.medicine.generic);
    if (score >= minimum && (!known || score > known.score)) best.set(match.medicine.generic, { match, score });
  }
  const found = [...best.values()];
  const containing = found.filter(({ score }) => score >= CONTAINS);
  return (containing.length > 0 ? containing : found)
    .sort((a, b) => b.score - a.score || a.match.medicine.generic.localeCompare(b.match.medicine.generic))
    .slice(0, limit)
    .map(({ match }) => match);
}

export const topMatches = (name: string): MedicineMatch[] => searchMedicines(name, 3);

export function strengthsFor(medicine: Medicine, form: Form | null): string[] {
  return [...new Set(medicine.forms.filter((f) => !form || f.form === form).flatMap((f) => f.strengths))];
}

const strengthKey = (text: string) =>
  text
    .toLowerCase()
    .replace(/milligrams?|मिलीग्राम|मिग्रा|एमजी/g, "mg")
    .replace(/micrograms?|माइक्रोग्राम/g, "mcg")
    .replace(/millilit(?:er|re)s?|मिलीलीटर|मिली|एमएल/g, "ml")
    .replace(/\bgrams?\b|ग्राम/g, "g")
    .replace(/percent|प्रतिशत/g, "%")
    .replace(/ per | प्रति /g, "/")
    .replace(/\s+/g, "");

/**
 * Maps a spoken strength to a listed one. A bare number ("Dolo 650") counts only when
 * exactly one listed strength has that number, so there is nothing to guess.
 */
export function matchStrength(medicine: Medicine, form: Form | null, spoken: string): string | null {
  const listed = strengthsFor(medicine, form);
  const wanted = strengthKey(spoken);
  const exact = listed.find((strength) => strengthKey(strength) === wanted);
  if (exact) return exact;
  if (!/^\d+(\.\d+)?$/.test(wanted)) return null;
  const sameNumber = listed.filter((strength) => strengthKey(strength).replace(/[a-z%]+$/, "") === wanted);
  return sameNumber.length === 1 ? (sameNumber[0] ?? null) : null;
}
