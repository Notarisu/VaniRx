import { VOCABULARY_LIMIT } from "@/lib/config";
import type { VocabularyEntry } from "@/lib/sarvam/dictate";
import { MEDICINES, type Medicine } from "./medicines";

/**
 * A listed name can be written in place of a similar one, so Dictate gets only the names this
 * doctor is likely to say: recent medicines first, then the specialty.
 */
export function vocabularyFor(specialty: string, recentGenerics: readonly string[]): VocabularyEntry[] {
  const recent = recentGenerics.flatMap((name) => MEDICINES.filter((medicine) => medicine.generic === name));
  const bySpecialty = MEDICINES.filter((medicine) => medicine.specialties.includes(specialty));
  const chosen: Medicine[] = [...new Set([...recent, ...bySpecialty])];
  const entries = chosen.flatMap((medicine) => [
    { word: medicine.generic, description: "Medicine, generic name" },
    ...medicine.brands.map((brand) => ({ word: brand, description: `Brand of ${medicine.generic}` })),
  ]);
  return entries.slice(0, VOCABULARY_LIMIT);
}
