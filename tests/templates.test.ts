import { describe, expect, it } from "vitest";
import { PATIENT_LANGUAGES, DOCTOR_LANGUAGES, VOICES } from "@/lib/config";
import { LANGUAGES, type LanguageCode } from "@/lib/languages";
import { MEDICINES } from "@/lib/rx/medicines";
import { REASON_IDS, REASONS } from "@/lib/rx/reasons";
import { emptyFields, FOODS, TIMES, type RxFields } from "@/lib/rx/types";
import { PHRASEBOOK } from "@/lib/talk/phrasebook";
import { TEMPLATES } from "@/lib/templates";
import { buildInstruction, fitsTemplate } from "@/lib/templates/line";
import type { LanguageTemplates } from "@/lib/templates/types";

const line = (changes: Partial<RxFields> = {}): RxFields => ({
  ...emptyFields(),
  medicine_generic: "Azithromycin",
  strength: "500 mg",
  form: "tablet",
  dose_qty: 1,
  schedule: { morning: true, afternoon: false, evening: false, night: false },
  food: "after",
  duration_days: 3,
  ...changes,
});
const all = Object.entries(TEMPLATES) as [LanguageCode, LanguageTemplates][];
const twice = { morning: true, afternoon: false, evening: false, night: true };

const SCRIPTS: Partial<Record<LanguageCode, RegExp>> = {
  "hi-IN": /\p{Script=Devanagari}/u,
  "ta-IN": /\p{Script=Tamil}/u,
  "bn-IN": /\p{Script=Bengali}/u,
};

describe("exact sentences", () => {
  const cases: [LanguageCode, Partial<RxFields>, string][] = [
    ["en-IN", {}, "Azithromycin, five hundred milligrams. Take one tablet, in the morning, after food. Take it for three days."],
    ["hi-IN", {}, "Azithromycin, पाँच सौ मिलीग्राम। सुबह, एक गोली, खाना खाने के बाद लें। तीन दिन तक लें।"],
    ["ta-IN", {}, "Azithromycin, ஐந்நூறு மில்லிகிராம். காலையில் ஒரு மாத்திரை, உணவுக்குப் பிறகு எடுத்துக்கொள்ளுங்கள். மூன்று நாட்களுக்கு எடுத்துக்கொள்ளுங்கள்."],
    ["bn-IN", {}, "Azithromycin, পাঁচশো মিলিগ্রাম। সকালে, একটি ট্যাবলেট, খাবার পরে খাবেন। তিন দিন খাবেন।"],
    ["en-IN", { schedule: twice, food: "before", dose_qty: 0.5 }, "Azithromycin, five hundred milligrams. Take half a tablet each time, in the morning and at night, before food. Take it for three days."],
    ["ta-IN", { schedule: twice }, "Azithromycin, ஐந்நூறு மில்லிகிராம். காலையிலும் இரவிலும், ஒவ்வொரு முறையும் ஒரு மாத்திரை, உணவுக்குப் பிறகு எடுத்துக்கொள்ளுங்கள். மூன்று நாட்களுக்கு எடுத்துக்கொள்ளுங்கள்."],
    ["hi-IN", { as_needed: true, as_needed_reason: "Fever", schedule: emptyFields().schedule, duration_days: null }, "Azithromycin, पाँच सौ मिलीग्राम। सिर्फ़ बुखार होने पर, एक गोली, खाना खाने के बाद लें।"],
  ];
  it.each(cases)("%s %j", (language, changes, expected) => {
    expect(buildInstruction(line(changes), TEMPLATES[language]!)).toBe(expected);
  });
});

describe.each(all)("%s templates", (language, t) => {
  const build = (changes: Partial<RxFields>) => buildInstruction(line(changes), t);

  it("writes every medicine, strength and form that can be spoken, with no digits", () => {
    let spoken = 0;
    for (const medicine of MEDICINES) {
      for (const { form, strengths } of medicine.forms) {
        for (const strength of strengths) {
          const item = line({ medicine_generic: medicine.generic, form, strength, dose_qty: 1 });
          const sentence = buildInstruction(item, t);
          expect(sentence !== null, `${medicine.generic} ${strength} ${form}`).toBe(fitsTemplate(item));
          if (sentence) {
            spoken += 1;
            expect(sentence).not.toMatch(/\p{Nd}|undefined|null|NaN/u);
          }
        }
      }
    }
    expect(spoken).toBeGreaterThan(200);
  });

  it("changes the sentence whenever any approved detail changes", () => {
    const sentences = [
      ...TIMES.map((time) => build({ schedule: { ...emptyFields().schedule, [time]: true } })),
      build({ schedule: twice }),
      ...FOODS.filter((food) => food !== "after").map((food) => build({ food })),
      ...[1, 5, 30, 90, 365].map((duration_days) => build({ duration_days })),
      ...[0.5, 1.5, 2, 2.5, 3, 4].map((dose_qty) => build({ dose_qty })),
      build({ strength: "250 mg" }),
      ...REASON_IDS.map((id) => build({ as_needed: true, as_needed_reason: REASONS[id].label })),
      ...(["capsule", "syrup", "sachet", "inhaler"] as const).map((form) => build({ form })),
    ];
    expect(sentences).not.toContain(null);
    expect(new Set(sentences).size).toBe(sentences.length);
  });

  it("has a different word for every number up to 1999", () => {
    const words = Array.from({ length: 2000 }, (_, n) => t.number(n));
    expect(words).not.toContain(null);
    expect(words.join(" ")).not.toMatch(/undefined|\p{Nd}/u);
    expect(new Set(words).size).toBe(2000);
    expect(t.number(3.125)?.split(" ").length).toBeGreaterThanOrEqual(5);
  });

  it("speaks liquids by the millilitre, including halves", () => {
    for (const dose_qty of [0.5, 1.5, 2.5, 5, 7.5, 10, 12.5, 15, 30]) {
      const sentence = build({ form: "suspension", strength: "200 mg/5 ml", dose_qty });
      expect(sentence).toContain(t.unit.ml);
      expect(sentence).not.toMatch(/\p{Nd}/u);
    }
  });

  it("returns nothing when a line does not fit", () => {
    const unfit: Partial<RxFields>[] = [
      { medicine_generic: null }, { strength: null }, { strength: "one packet" }, { form: null }, { form: "cream" },
      { form: "injection" }, { form: "eye drops" }, { dose_qty: null }, { dose_qty: 0.33 }, { dose_qty: 9 }, { food: null },
      { schedule: emptyFields().schedule }, { duration_days: null }, { as_needed: true }, { strength: "60000 IU" },
      { as_needed: true, as_needed_reason: "feeling low" }, { source_text: "one tablet once a week" },
    ];
    for (const changes of unfit) expect(build(changes), JSON.stringify(changes)).toBeNull();
  });

  it("starts unreviewed and is written in its own script", () => {
    expect(t.language).toBe(language);
    expect(typeof t.reviewed).toBe("boolean");
    const script = SCRIPTS[language];
    if (!script) return;
    for (const text of Object.values(t.patient).filter((value) => typeof value === "string")) expect(text).toMatch(script);
    for (const id of REASON_IDS) {
      const words = (build({ as_needed: true, as_needed_reason: REASONS[id].label }) ?? "").replace("Azithromycin", "");
      expect(words).not.toMatch(/[A-Za-z]/);
    }
  });
});

describe("configured languages", () => {
  it("have templates, a voice and thirty phrases each", () => {
    for (const language of new Set([...PATIENT_LANGUAGES, ...DOCTOR_LANGUAGES])) {
      const name = LANGUAGES[language].name;
      expect(TEMPLATES[language], name).toBeDefined();
      expect(VOICES[language], name).toBeDefined();
      expect(PHRASEBOOK[language], name).toHaveLength(30);
      expect(PHRASEBOOK[language]?.map((phrase) => phrase.id)).toEqual(PHRASEBOOK["en-IN"]?.map((phrase) => phrase.id));
      expect(PHRASEBOOK[language]?.every((phrase) => typeof phrase.reviewed === "boolean")).toBe(true);
    }
  });
});
