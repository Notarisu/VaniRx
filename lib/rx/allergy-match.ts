import { ALLERGY_CLASSES, findMedicine } from "./medicines";
import type { Allergy } from "./types";

const CLASS_WORDS: Record<string, string> = {
  penicillins: "penicillin",
  sulfa: "sulfonamide",
  sulpha: "sulfonamide",
  "sulfa drugs": "sulfonamide",
  sulfonamides: "sulfonamide",
  nsaids: "nsaid",
  painkillers: "nsaid",
  cephalosporins: "cephalosporin",
  steroids: "corticosteroid",
  steroid: "corticosteroid",
};

/** Links an allergy to a class or a listed medicine. Unknown substances are kept, but cannot be checked. */
export function toAllergy(label: string): Allergy {
  const name = label.trim().toLowerCase();
  const allergyClass = CLASS_WORDS[name] ?? (ALLERGY_CLASSES.includes(name) ? name : null);
  if (allergyClass) return { label: label.trim(), matches: allergyClass };
  const medicine = findMedicine(name)?.medicine;
  if (!medicine) return { label: label.trim(), matches: null };
  // A reaction to one member of a class is treated as an allergy to the whole class.
  return { label: label.trim(), matches: medicine.allergy_classes[0] ?? medicine.generic };
}
