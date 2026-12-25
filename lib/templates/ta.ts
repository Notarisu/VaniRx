import type { LanguageTemplates } from "./types";
import { withDecimals } from "./numbers";

const UNDER_20 = (
  "பூஜ்ஜியம் ஒன்று இரண்டு மூன்று நான்கு ஐந்து ஆறு ஏழு எட்டு ஒன்பது பத்து பதினொன்று பன்னிரண்டு பதிமூன்று பதினான்கு " +
  "பதினைந்து பதினாறு பதினேழு பதினெட்டு பத்தொன்பது"
).split(" ");
const TENS = ["", "", ..."இருபது முப்பது நாற்பது ஐம்பது அறுபது எழுபது எண்பது தொண்ணூறு".split(" ")];
const TENS_JOINING = ["", "", ..."இருபத்து முப்பத்து நாற்பத்து ஐம்பத்து அறுபத்து எழுபத்து எண்பத்து தொண்ணூற்று".split(" ")];
const HUNDREDS = ["", ..."நூறு இருநூறு முந்நூறு நானூறு ஐந்நூறு அறுநூறு எழுநூறு எண்ணூறு தொள்ளாயிரம்".split(" ")];
const HUNDREDS_JOINING = [
  "",
  ..."நூற்று இருநூற்று முந்நூற்று நானூற்று ஐந்நூற்று அறுநூற்று எழுநூற்று எண்ணூற்று தொள்ளாயிரத்து".split(" "),
];

function whole(n: number): string | null {
  if (n < 20) return UNDER_20[n] ?? null;
  if (n < 100) return n % 10 ? `${TENS_JOINING[Math.floor(n / 10)]} ${UNDER_20[n % 10]}` : (TENS[n / 10] ?? null);
  if (n < 1000) return n % 100 ? `${HUNDREDS_JOINING[Math.floor(n / 100)]} ${whole(n % 100)}` : (HUNDREDS[n / 100] ?? null);
  if (n < 2000) return n % 1000 ? `ஆயிரத்து ${whole(n % 1000)}` : "ஆயிரம்";
  return null;
}

const number = withDecimals(whole, "புள்ளி");

const HALVES = ["அரை", ..."ஒன்றரை இரண்டரை மூன்றரை நான்கரை ஐந்தரை ஆறரை ஏழரை எட்டரை ஒன்பதரை பத்தரை".split(" ")];

function amount(quantity: number): string | null {
  if (quantity === 1) return "ஒரு";
  return quantity % 1 === 0.5 ? (HALVES[Math.floor(quantity)] ?? number(quantity)) : number(quantity);
}

const FOOD = {
  before: "உணவுக்கு முன்",
  after: "உணவுக்குப் பிறகு",
  with: "உணவுடன்",
  any: "உணவுக்கு முன்னும் பின்னும் எப்போது வேண்டுமானாலும்",
};
const ONE_TIME = { morning: "காலையில்", afternoon: "மதியம்", evening: "மாலையில்", night: "இரவில்" };
const EACH_TIME = { morning: "காலையிலும்", afternoon: "மதியமும்", evening: "மாலையிலும்", night: "இரவிலும்" };
const REASONS = {
  fever: "காய்ச்சல் இருந்தால் மட்டும்",
  pain: "வலி இருந்தால் மட்டும்",
  headache: "தலைவலி இருந்தால் மட்டும்",
  stomach_pain: "வயிற்று வலி இருந்தால் மட்டும்",
  cough: "இருமல் இருந்தால் மட்டும்",
  runny_nose: "மூக்கு ஒழுகினால் மட்டும்",
  vomiting: "வாந்தி வந்தால் மட்டும்",
  acidity: "நெஞ்செரிச்சல் இருந்தால் மட்டும்",
  loose_motions: "வயிற்றுப்போக்கு இருந்தால் மட்டும்",
  itching: "அரிப்பு இருந்தால் மட்டும்",
  breathlessness: "மூச்சுத் திணறல் இருந்தால் மட்டும்",
  dizziness: "தலைச்சுற்றல் இருந்தால் மட்டும்",
};

export const ta: LanguageTemplates = {
  language: "ta-IN",
  reviewed: false,
  number,
  joinName: "மற்றும்",
  unit: { mg: "மில்லிகிராம்", mcg: "மைக்ரோகிராம்", g: "கிராம்", ml: "மில்லிலிட்டர்", IU: "யூனிட்", "%": "சதவீதம்" },
  concentration: (strength, volume) => `ஒவ்வொரு ${volume} மருந்திலும் ${strength}`,
  dose: (form, quantity) => {
    const words = amount(quantity);
    if (words === null) return null;
    switch (form) {
      case "tablet":
        return `${words} ${quantity >= 2 && Number.isInteger(quantity) ? "மாத்திரைகள்" : "மாத்திரை"}`;
      case "capsule":
        return `${words} ${quantity >= 2 ? "கேப்ஸ்யூல்கள்" : "கேப்ஸ்யூல்"}`;
      case "sachet":
        return `${words} பாக்கெட்`;
      case "inhaler":
        return `இன்ஹேலரிலிருந்து ${words} பஃப்`;
      default:
        return `${words} மில்லிலிட்டர் மருந்து`;
    }
  },
  sentence: ({ medicine, strength, dose, times, food, days, reason }) => {
    const parts = [
      reason ? REASONS[reason] : "",
      times.length > 1
        ? `${times.map((time) => EACH_TIME[time]).join(" ")}, ஒவ்வொரு முறையும் ${dose}`
        : [...times.map((time) => ONE_TIME[time]), dose].join(" "),
      food ? FOOD[food] : "",
    ].filter(Boolean);
    const take = "எடுத்துக்கொள்ளுங்கள்.";
    const length = days ? (days.count === 1 ? ` ஒரு நாள் மட்டும் ${take}` : ` ${days.words} நாட்களுக்கு ${take}`) : "";
    return `${medicine}, ${strength}. ${parts.join(", ")} ${take}${length}`;
  },
  patient: {
    consent: "இந்த உரையாடலை மொழிபெயர்க்க உங்கள் குரலைப் பதிவு செய்யலாமா? பதிவு சேமிக்கப்படாது.",
    title: "உங்கள் மருந்துகள்",
    forPatient: (name) => `${name} அவர்களுக்கு`,
    playAll: "அனைத்தையும் கேட்க",
    stop: "நிறுத்து",
    listen: "கேட்க",
    playing: "ஒலிக்கிறது",
    audioFailed: "ஒலி இயங்கவில்லை. மீண்டும் முயற்சிக்கவும்.",
    askDoctor: "உங்கள் மருத்துவரிடம் அல்லது மருந்தாளரிடம் கேளுங்கள்",
    draftWording: "வரைவு வாசகம்",
    notice: "இது ஒரு மாதிரி மட்டுமே. சிகிச்சைக்குப் பயன்படுத்த வேண்டாம்.",
    advice: "மருத்துவரின் ஆலோசனை",
    times: { morning: "காலை", afternoon: "மதியம்", evening: "மாலை", night: "இரவு" },
    print: "அச்சிடு",
  },
};
