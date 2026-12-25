import type { LanguageTemplates } from "./types";
import { withDecimals } from "./numbers";

const SMALL = [
  "zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve",
  "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen",
];
const TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];

function whole(n: number): string | null {
  if (n < 20) return SMALL[n] ?? null;
  if (n < 100) return [TENS[Math.floor(n / 10)], n % 10 ? SMALL[n % 10] : ""].filter(Boolean).join("-");
  if (n < 1000) return [`${SMALL[Math.floor(n / 100)]} hundred`, n % 100 ? whole(n % 100) : ""].filter(Boolean).join(" ");
  if (n < 100_000) return [`${whole(Math.floor(n / 1000))} thousand`, n % 1000 ? whole(n % 1000) : ""].filter(Boolean).join(" ");
  return null;
}

const number = withDecimals(whole, "point");
const HALVES: Record<string, string> = { "0.5": "half a", "1.5": "one and a half", "2.5": "two and a half" };

const FOOD = { before: "before food", after: "after food", with: "with food", any: "before or after food, either is fine" };
const TIMES = { morning: "in the morning", afternoon: "in the afternoon", evening: "in the evening", night: "at night" };
const REASONS = {
  fever: "you have a fever",
  pain: "you have pain",
  headache: "you have a headache",
  stomach_pain: "you have stomach pain",
  cough: "you have a cough",
  runny_nose: "you have a runny nose",
  vomiting: "you are vomiting",
  acidity: "you have acidity",
  loose_motions: "you have loose motions",
  itching: "you have itching",
  breathlessness: "you are short of breath",
  dizziness: "you feel dizzy",
};

const list = (items: string[]) =>
  items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;

export const en: LanguageTemplates = {
  language: "en-IN",
  reviewed: false,
  number,
  joinName: "and",
  unit: { mg: "milligrams", mcg: "micrograms", g: "grams", ml: "millilitres", IU: "international units", "%": "percent" },
  concentration: (amount, volume) => `${amount} in every ${volume}`,
  dose: (form, quantity) => {
    if (form === "syrup" || form === "suspension") {
      const words = number(quantity);
      return words && `${words} millilitres`;
    }
    const words = HALVES[quantity] ?? number(quantity);
    const noun = form === "inhaler" ? "puff" : form;
    return words && `${words} ${noun}${quantity > 1 ? "s" : ""}`;
  },
  sentence: ({ medicine, strength, dose, inhaled, times, food, days, reason }) => {
    const when = list(times.map((time) => TIMES[time]));
    const action = [
      `Take ${dose}${times.length > 1 ? " each time" : ""}`,
      when,
      food ? FOOD[food] : "",
      reason ? `only when ${REASONS[reason]}` : "",
    ].filter(Boolean);
    const name = `${medicine}${inhaled ? " inhaler" : ""}, ${strength}.`;
    const length = days ? ` Take it for ${days.words} ${days.count === 1 ? "day only" : "days"}.` : "";
    return `${name} ${action.join(", ")}.${length}`;
  },
  patient: {
    consent: "May we record your voice to translate this visit? The recording is not saved.",
    title: "Your medicines",
    forPatient: (name) => `For ${name}`,
    playAll: "Play all",
    stop: "Stop",
    listen: "Listen",
    playing: "Playing",
    audioFailed: "The audio did not play. Please try again.",
    askDoctor: "Please ask your doctor or pharmacist",
    draftWording: "Draft wording",
    notice: "Prototype. Not for clinical use.",
    advice: "Advice from your doctor",
    times: { morning: "Morning", afternoon: "Afternoon", evening: "Evening", night: "Night" },
    print: "Print",
  },
};
