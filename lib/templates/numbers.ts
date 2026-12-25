/** Builds a decimal such as 6.25 as "six point two five" from a language's whole numbers. */
export function withDecimals(whole: (value: number) => string | null, point: string) {
  return (value: number): string | null => {
    if (!Number.isFinite(value) || value < 0) return null;
    const [integer = "0", fraction] = String(value).split(".");
    const integerWords = whole(Number(integer));
    if (!fraction || integerWords === null) return integerWords;
    const digits = [...fraction].map((digit) => whole(Number(digit)));
    return digits.includes(null) ? null : [integerWords, point, ...digits].join(" ");
  };
}
