import type { LanguageTemplates } from "./types";
import { withDecimals } from "./numbers";

const UNDER_100 = (
  "शून्य एक दो तीन चार पाँच छह सात आठ नौ दस ग्यारह बारह तेरह चौदह पंद्रह सोलह सत्रह अठारह उन्नीस " +
  "बीस इक्कीस बाईस तेईस चौबीस पच्चीस छब्बीस सत्ताईस अट्ठाईस उनतीस तीस इकतीस बत्तीस तैंतीस चौंतीस पैंतीस छत्तीस सैंतीस अड़तीस उनतालीस " +
  "चालीस इकतालीस बयालीस तैंतालीस चौवालीस पैंतालीस छियालीस सैंतालीस अड़तालीस उनचास पचास इक्यावन बावन तिरपन चौवन पचपन छप्पन सत्तावन अट्ठावन उनसठ " +
  "साठ इकसठ बासठ तिरसठ चौंसठ पैंसठ छियासठ सड़सठ अड़सठ उनहत्तर सत्तर इकहत्तर बहत्तर तिहत्तर चौहत्तर पचहत्तर छिहत्तर सतहत्तर अठहत्तर उनासी " +
  "अस्सी इक्यासी बयासी तिरासी चौरासी पचासी छियासी सत्तासी अट्ठासी नवासी नब्बे इक्यानवे बानवे तिरानवे चौरानवे पचानवे छियानवे सत्तानवे अट्ठानवे निन्यानवे"
).split(" ");

function whole(n: number): string | null {
  if (n < 100) return UNDER_100[n] ?? null;
  if (n < 1000) return [`${UNDER_100[Math.floor(n / 100)]} सौ`, n % 100 ? whole(n % 100) : ""].filter(Boolean).join(" ");
  if (n < 100_000) {
    return [`${UNDER_100[Math.floor(n / 1000)]} हज़ार`, n % 1000 ? whole(n % 1000) : ""].filter(Boolean).join(" ");
  }
  return null;
}

const number = withDecimals(whole, "दशमलव");

function amount(quantity: number): string | null {
  if (quantity % 1 !== 0.5) return number(quantity);
  if (quantity === 0.5) return "आधा";
  if (quantity === 1.5) return "डेढ़";
  if (quantity === 2.5) return "ढाई";
  const base = whole(Math.floor(quantity));
  return base && `साढ़े ${base}`;
}

const FOOD = {
  before: "खाना खाने से पहले",
  after: "खाना खाने के बाद",
  with: "खाने के साथ",
  any: "खाने से पहले या बाद, कभी भी",
};
const TIMES = { morning: "सुबह", afternoon: "दोपहर", evening: "शाम", night: "रात" };
const REASONS = {
  fever: "सिर्फ़ बुखार होने पर",
  pain: "सिर्फ़ दर्द होने पर",
  headache: "सिर्फ़ सिरदर्द होने पर",
  stomach_pain: "सिर्फ़ पेट दर्द होने पर",
  cough: "सिर्फ़ खाँसी होने पर",
  runny_nose: "सिर्फ़ नाक बहने पर",
  vomiting: "सिर्फ़ उल्टी होने पर",
  acidity: "सिर्फ़ एसिडिटी होने पर",
  loose_motions: "सिर्फ़ दस्त होने पर",
  itching: "सिर्फ़ खुजली होने पर",
  breathlessness: "सिर्फ़ साँस फूलने पर",
  dizziness: "सिर्फ़ चक्कर आने पर",
};

const list = (items: string[]) =>
  items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} और ${items.at(-1)}`;

export const hi: LanguageTemplates = {
  language: "hi-IN",
  reviewed: false,
  number,
  joinName: "और",
  unit: { mg: "मिलीग्राम", mcg: "माइक्रोग्राम", g: "ग्राम", ml: "मिलीलीटर", IU: "यूनिट", "%": "प्रतिशत" },
  concentration: (strength, volume) => `हर ${volume} में ${strength}`,
  dose: (form, quantity) => {
    const words = amount(quantity);
    if (words === null) return null;
    switch (form) {
      case "tablet":
        return quantity === 0.5 ? "आधी गोली" : `${words} ${quantity >= 2 ? "गोलियाँ" : "गोली"}`;
      case "capsule":
        return `${words} कैप्सूल`;
      case "sachet":
        return `${words} पैकेट`;
      case "inhaler":
        return `इनहेलर से ${words} पफ़`;
      default:
        return `${words} मिलीलीटर दवा`;
    }
  },
  sentence: ({ medicine, strength, dose, times, food, days, reason }) => {
    const parts = [
      reason ? REASONS[reason] : "",
      list(times.map((time) => TIMES[time])),
      times.length > 1 ? `हर बार ${dose}` : dose,
      food ? FOOD[food] : "",
    ].filter(Boolean);
    const length = days ? (days.count === 1 ? " सिर्फ़ एक दिन लें।" : ` ${days.words} दिन तक लें।`) : "";
    return `${medicine}, ${strength}। ${parts.join(", ")} लें।${length}`;
  },
  patient: {
    consent: "क्या हम इस बातचीत का अनुवाद करने के लिए आपकी आवाज़ रिकॉर्ड कर सकते हैं? रिकॉर्डिंग सहेजी नहीं जाएगी।",
    title: "आपकी दवाएँ",
    forPatient: (name) => `${name} के लिए`,
    playAll: "सब सुनें",
    stop: "रोकें",
    listen: "सुनें",
    playing: "चल रहा है",
    audioFailed: "आवाज़ नहीं चली। कृपया फिर से कोशिश करें।",
    askDoctor: "कृपया अपने डॉक्टर या फ़ार्मासिस्ट से पूछें",
    draftWording: "शब्दों की जाँच बाकी है",
    notice: "यह केवल नमूना है। इलाज के लिए इस्तेमाल न करें।",
    advice: "डॉक्टर की सलाह",
    times: TIMES,
    print: "प्रिंट करें",
  },
};
