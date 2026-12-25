const NATIVE_ZEROS = [0x0966, 0x09e6, 0x0a66, 0x0ae6, 0x0b66, 0x0be6, 0x0c66, 0x0ce6, 0x0d66, 0x0660, 0x06f0];

/** Rewrites Indian-script digits as 0-9. */
export function toAsciiDigits(text: string): string {
  return text.replace(/\p{Nd}/gu, (char) => {
    const code = char.codePointAt(0) ?? 0;
    const zero = NATIVE_ZEROS.find((start) => code >= start && code <= start + 9);
    return zero === undefined ? char : String(code - zero);
  });
}

/** Lowercase, plain digits and single spaces, for checking that a quote really appears in a text. */
export function comparable(text: string): string {
  return toAsciiDigits(text.normalize("NFC"))
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}.%/-]+/gu, " ")
    .replace(/\.(?!\d)/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Every number in the text, sorted, so that word order between languages does not matter. */
export function numbersIn(text: string): number[] {
  const plain = toAsciiDigits(text).replace(/\d{1,3}(?:,\d{2,3})*,\d{3}(?!\d)/g, (grouped) => grouped.replaceAll(",", ""));
  return (plain.match(/\d+(?:\.\d+)?/g) ?? []).map(Number).sort((a, b) => a - b);
}

export const sameNumbers = (a: string, b: string): boolean => {
  const left = numbersIn(a);
  const right = numbersIn(b);
  return left.length === right.length && left.every((value, index) => value === right[index]);
};

const NUMBER_WORDS: Record<string, number> = {
  half: 0.5, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  fourteen: 14, fifteen: 15, twenty: 20, thirty: 30,
  आधा: 0.5, आधी: 0.5, एक: 1, डेढ़: 1.5, दो: 2, ढाई: 2.5, तीन: 3, चार: 4, पांच: 5, पाँच: 5, छह: 6, छः: 6, छे: 6, सात: 7, आठ: 8,
  नौ: 9, दस: 10, चौदह: 14, पंद्रह: 15, पन्द्रह: 15, बीस: 20, तीस: 30,
};
const WORD_VALUES = new Map(Object.entries(NUMBER_WORDS).map(([word, value]) => [word.normalize("NFC"), value]));

/** Numbers said as digits or as common English and Hindi words, from a text that `comparable` has cleaned. */
export function spokenNumbers(text: string): number[] {
  const words = text.split(/[\s-]+/).flatMap((word) => WORD_VALUES.get(word) ?? []);
  const articles = /\ban? (?:tablet|capsule|sachet|puff|week|month)/.test(text) ? [1] : [];
  return [...numbersIn(text), ...words, ...articles];
}
