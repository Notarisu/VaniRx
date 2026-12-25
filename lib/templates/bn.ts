import type { LanguageTemplates } from "./types";
import { withDecimals } from "./numbers";

const UNDER_100 = (
  "শূন্য এক দুই তিন চার পাঁচ ছয় সাত আট নয় দশ এগারো বারো তেরো চৌদ্দ পনেরো ষোলো সতেরো আঠারো উনিশ " +
  "কুড়ি একুশ বাইশ তেইশ চব্বিশ পঁচিশ ছাব্বিশ সাতাশ আটাশ ঊনত্রিশ ত্রিশ একত্রিশ বত্রিশ তেত্রিশ চৌত্রিশ পঁয়ত্রিশ ছত্রিশ সাঁইত্রিশ আটত্রিশ ঊনচল্লিশ " +
  "চল্লিশ একচল্লিশ বিয়াল্লিশ তেতাল্লিশ চুয়াল্লিশ পঁয়তাল্লিশ ছেচল্লিশ সাতচল্লিশ আটচল্লিশ ঊনপঞ্চাশ পঞ্চাশ একান্ন বাহান্ন তিপ্পান্ন চুয়ান্ন পঞ্চান্ন ছাপ্পান্ন সাতান্ন আটান্ন ঊনষাট " +
  "ষাট একষট্টি বাষট্টি তেষট্টি চৌষট্টি পঁয়ষট্টি ছেষট্টি সাতষট্টি আটষট্টি ঊনসত্তর সত্তর একাত্তর বাহাত্তর তিয়াত্তর চুয়াত্তর পঁচাত্তর ছিয়াত্তর সাতাত্তর আটাত্তর ঊনআশি " +
  "আশি একাশি বিরাশি তিরাশি চুরাশি পঁচাশি ছিয়াশি সাতাশি অষ্টআশি ঊননব্বই নব্বই একানব্বই বিরানব্বই তিরানব্বই চুরানব্বই পঁচানব্বই ছিয়ানব্বই সাতানব্বই আটানব্বই নিরানব্বই"
).split(" ");
const HUNDREDS = ["", ..."একশো দুশো তিনশো চারশো পাঁচশো ছয়শো সাতশো আটশো নয়শো".split(" ")];

function whole(n: number): string | null {
  if (n < 100) return UNDER_100[n] ?? null;
  if (n < 1000) return [HUNDREDS[Math.floor(n / 100)], n % 100 ? whole(n % 100) : ""].filter(Boolean).join(" ");
  if (n < 100_000) {
    return [`${UNDER_100[Math.floor(n / 1000)]} হাজার`, n % 1000 ? whole(n % 1000) : ""].filter(Boolean).join(" ");
  }
  return null;
}

const number = withDecimals(whole, "দশমিক");

function amount(quantity: number): string | null {
  if (quantity % 1 !== 0.5) return number(quantity);
  if (quantity === 0.5) return "আধা";
  if (quantity === 1.5) return "দেড়";
  if (quantity === 2.5) return "আড়াই";
  const base = whole(Math.floor(quantity));
  return base && `সাড়ে ${base}`;
}

const COUNTED: Record<string, string> = {
  "0.5": "অর্ধেক", "1": "একটি", "1.5": "দেড়খানা", "2": "দুটি", "2.5": "আড়াইখানা", "3": "তিনটি", "4": "চারটি",
};

const FOOD = {
  before: "খাবার আগে",
  after: "খাবার পরে",
  with: "খাবারের সঙ্গে",
  any: "খাবার আগে বা পরে, যেকোনো সময়",
};
const TIMES = { morning: "সকালে", afternoon: "দুপুরে", evening: "সন্ধ্যায়", night: "রাতে" };
const REASONS = {
  fever: "শুধু জ্বর হলে",
  pain: "শুধু ব্যথা হলে",
  headache: "শুধু মাথাব্যথা হলে",
  stomach_pain: "শুধু পেটে ব্যথা হলে",
  cough: "শুধু কাশি হলে",
  runny_nose: "শুধু নাক দিয়ে জল পড়লে",
  vomiting: "শুধু বমি হলে",
  acidity: "শুধু অম্বল হলে",
  loose_motions: "শুধু পাতলা পায়খানা হলে",
  itching: "শুধু চুলকানি হলে",
  breathlessness: "শুধু শ্বাসকষ্ট হলে",
  dizziness: "শুধু মাথা ঘুরলে",
};

const list = (items: string[]) =>
  items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} ও ${items.at(-1)}`;

export const bn: LanguageTemplates = {
  language: "bn-IN",
  reviewed: false,
  number,
  joinName: "এবং",
  unit: { mg: "মিলিগ্রাম", mcg: "মাইক্রোগ্রাম", g: "গ্রাম", ml: "মিলিলিটার", IU: "ইউনিট", "%": "শতাংশ" },
  concentration: (strength, volume) => `প্রতি ${volume} ওষুধে ${strength}`,
  dose: (form, quantity) => {
    const counted = COUNTED[quantity];
    const words = amount(quantity);
    switch (form) {
      case "tablet":
        return counted ? `${counted} ট্যাবলেট` : null;
      case "capsule":
        return counted ? `${counted} ক্যাপসুল` : null;
      case "sachet":
        return counted ? `${counted} প্যাকেট` : null;
      case "inhaler":
        return words && `ইনহেলার থেকে ${words} পাফ`;
      default:
        return words && `${words} মিলিলিটার ওষুধ`;
    }
  },
  sentence: ({ medicine, strength, dose, inhaled, times, food, days, reason }) => {
    const take = inhaled ? "নেবেন।" : "খাবেন।";
    const parts = [
      reason ? REASONS[reason] : "",
      list(times.map((time) => TIMES[time])),
      times.length > 1 ? `প্রতিবার ${dose}` : dose,
      food ? FOOD[food] : "",
    ].filter(Boolean);
    const length = days ? (days.count === 1 ? ` শুধু এক দিন ${take}` : ` ${days.words} দিন ${take}`) : "";
    return `${medicine}, ${strength}। ${parts.join(", ")} ${take}${length}`;
  },
  patient: {
    consent: "এই কথোপকথন অনুবাদ করার জন্য আমরা কি আপনার কণ্ঠস্বর রেকর্ড করতে পারি? রেকর্ডিং সংরক্ষণ করা হবে না।",
    title: "আপনার ওষুধ",
    forPatient: (name) => `${name}-এর জন্য`,
    playAll: "সব শুনুন",
    stop: "থামান",
    listen: "শুনুন",
    playing: "চলছে",
    audioFailed: "শব্দ চালানো যায়নি। আবার চেষ্টা করুন।",
    askDoctor: "অনুগ্রহ করে আপনার ডাক্তার বা ফার্মাসিস্টকে জিজ্ঞাসা করুন",
    draftWording: "খসড়া ভাষা",
    notice: "এটি শুধু একটি নমুনা। চিকিৎসার জন্য ব্যবহার করবেন না।",
    advice: "ডাক্তারের পরামর্শ",
    times: { morning: "সকাল", afternoon: "দুপুর", evening: "সন্ধ্যা", night: "রাত" },
    print: "প্রিন্ট করুন",
  },
};
