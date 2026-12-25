import { MEDICINES } from "./medicines";

const DOSAGE = /\d\s*(?:mg|mcg|ml|g)\b|\b(?:tablets?|capsules?|puffs?|dose|dosage)\b|मिलीग्राम|मिलीलीटर|एमजी|गोली|गोलियाँ|गोलियां|टैबलेट|कैप्सूल|ख़ुराक|खुराक/iu;

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const alternatives = (names: string[]) => names.map(escape).join("|");

const GENERIC = new RegExp(String.raw`(?<!\p{L})(?:${alternatives(MEDICINES.map(({ generic }) => generic))})(?!\p{L})`, "iu");
// Brands such as "Pan" are also ordinary words, so a brand counts only with its capital letter.
const BRAND = new RegExp(String.raw`(?<!\p{L})(?:${alternatives(MEDICINES.flatMap(({ brands }) => brands))})(?!\p{L})`, "u");

/** Free-text advice is translated by a model, so it must never carry a dosage. */
export function adviceDosageProblem(text: string): string | null {
  return DOSAGE.test(text) || GENERIC.test(text) || BRAND.test(text)
    ? "Put medicines and doses in a medicine line, not in general advice."
    : null;
}
