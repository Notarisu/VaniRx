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
