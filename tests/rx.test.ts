import { describe, expect, it } from "vitest";
import { adviceDosageProblem } from "@/lib/rx/advice";
import { toAllergy } from "@/lib/rx/allergy-match";
import { blockingFlags, checkItem, type CheckContext } from "@/lib/rx/checks";
import { applyEdit } from "@/lib/rx/edit";
import { groundItem } from "@/lib/rx/extract";
import { saysNotDaily } from "@/lib/rx/frequency";
import { findMedicine, matchStrength, MEDICINES, searchMedicines, topMatches } from "@/lib/rx/medicines";
import { emptyFields, type RxFields } from "@/lib/rx/types";
import { vocabularyFor } from "@/lib/rx/vocabulary";
import { VOCABULARY_LIMIT } from "@/lib/config";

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
const clean: CheckContext = { others: [], allergies: [], corrections: [] };
const codes = (item: RxFields, context: Partial<CheckContext> = {}) =>
  checkItem(item, { ...clean, ...context }).map((flag) => flag.code);
const missingFields = (item: RxFields) =>
  checkItem(item, clean).filter((flag) => flag.code === "missing").map((flag) => flag.field);

describe("medicine search", () => {
  it("never adds a brand the doctor did not type", () => {
    expect(searchMedicines("azith", 6)[0]).toMatchObject({ medicine: { generic: "Azithromycin" }, brand: null });
    expect(searchMedicines("azithral", 6)[0]).toMatchObject({ medicine: { generic: "Azithromycin" }, brand: "Azithral" });
  });

  it("lists other names only when nothing contains what was typed", () => {
    expect(searchMedicines("azith", 6)).toHaveLength(1);
    expect(searchMedicines("azythromicin", 3).map(({ medicine }) => medicine.generic)).toContain("Azithromycin");
  });
});

describe("medicine list", () => {
  it("has at most 150 entries and no name that points to two medicines", () => {
    const names = MEDICINES.flatMap((medicine) => [medicine.generic, ...medicine.brands].map((name) => name.toLowerCase()));
    expect(MEDICINES.length).toBeLessThanOrEqual(150);
    expect(new Set(names).size).toBe(names.length);
  });

  it("matches exact names only, ignoring case, and never corrects a near miss", () => {
    expect(findMedicine("azithromycin")?.medicine.generic).toBe("Azithromycin");
    expect(findMedicine("AUGMENTIN")).toMatchObject({ brand: "Augmentin", medicine: { generic: "Amoxicillin + Clavulanic acid" } });
    expect(findMedicine("Azithromicin")).toBeNull();
  });

  it("offers the three closest names for a near miss", () => {
    const matches = topMatches("Azithromicin");
    expect(matches).toHaveLength(3);
    expect(matches[0]?.medicine.generic).toBe("Azithromycin");
  });

  it("searches generics and brands while typing", () => {
    expect(searchMedicines("azee", 5)[0]).toMatchObject({ brand: "Azee", medicine: { generic: "Azithromycin" } });
    expect(searchMedicines("amox", 5).map((match) => match.medicine.generic)).toContain("Amoxicillin");
  });

  it("accepts a bare number only when one listed strength has it", () => {
    const paracetamol = findMedicine("Paracetamol")!.medicine;
    expect(matchStrength(paracetamol, "tablet", "650")).toBe("650 mg");
    expect(matchStrength(paracetamol, "tablet", "500 मिलीग्राम")).toBe("500 mg");
    expect(matchStrength(findMedicine("Augmentin")!.medicine, "tablet", "625")).toBeNull();
  });
});

describe("medicine checks", () => {
  it("passes a complete, listed line", () => expect(blockingFlags(checkItem(line(), clean))).toEqual([]));
  it("blocks a medicine that is not in the list", () => {
    expect(checkItem(line({ medicine_generic: "Azithromicin" }), clean)).toMatchObject([{ code: "not_in_list", severity: "block" }]);
  });
  it("blocks an unlisted strength or form", () => {
    expect(codes(line({ strength: "300 mg" }))).toContain("strength_unknown");
    expect(codes(line({ form: "cream" }))).toContain("form_unknown");
  });
  it("asks for every detail the doctor did not say", () => {
    expect(missingFields({ ...emptyFields(), medicine_generic: "Azithromycin" })).toEqual(["strength", "form", "schedule", "duration_days"]);
    expect(missingFields(line({ dose_qty: null, food: null }))).toEqual(["dose_qty", "food"]);
    expect(missingFields(line({ as_needed: true, duration_days: null }))).toEqual(["as_needed_reason"]);
    expect(missingFields(emptyFields())).toEqual(["medicine_generic"]);
  });
  it("blocks duplicates", () => expect(codes(line(), { others: [line()] })).toContain("duplicate"));
  it("blocks an allergy-class conflict and leaves other classes alone", () => {
    const allergies = [toAllergy("Penicillin")];
    const amoxicillin = line({ medicine_generic: "Amoxicillin", form: "capsule" });
    expect(blockingFlags(checkItem(amoxicillin, { ...clean, allergies })).map((flag) => flag.code)).toEqual(["allergy"]);
    expect(codes(line(), { allergies })).not.toContain("allergy");
  });
  it("blocks the medicine itself when it has no class", () => {
    const paracetamol = line({ medicine_generic: "Paracetamol" });
    expect(codes(paracetamol, { allergies: [toAllergy("Crocin")] })).toContain("allergy");
  });
  it("lets an override through only with a reason", () => {
    const flags = checkItem(line(), { ...clean, allergies: [toAllergy("macrolide")] });
    expect(blockingFlags(flags)).toHaveLength(1);
    expect(blockingFlags(flags.map((flag) => ({ ...flag, override_reason: "Tolerated before" })))).toEqual([]);
  });
  it("warns when it cannot check an allergy", () => {
    expect(checkItem(line(), { ...clean, allergies: [toAllergy("dust")] })).toContainEqual(
      expect.objectContaining({ code: "allergy_unchecked", severity: "warn" }),
    );
  });
  it("warns about lookalike names and names that Dictate changed", () => {
    const flags = checkItem(line(), { ...clean, corrections: [{ heard: "azithral", wrote: "Azithromycin" }] });
    expect(flags.map((flag) => [flag.code, flag.severity])).toEqual([["name_corrected", "warn"], ["lookalike", "warn"]]);
  });
  it("keeps weekly medicines out of the daily form", () => {
    for (const text of ["Methotrexate 7.5 mg once a week", "हफ़्ते में एक बार", "एक दिन छोड़कर", "on alternate days", "three times a week"]) {
      expect(saysNotDaily(text), text).toBe(true);
    }
    for (const text of ["twice a day for one week", "एक हफ़्ते तक", "दो सप्ताह के लिए"]) expect(saysNotDaily(text), text).toBe(false);
    const weekly = line({ medicine_generic: "Methotrexate", strength: "7.5 mg", schedule: emptyFields().schedule, duration_days: null, source_text: "once a week" });
    expect(checkItem(weekly, clean).map((flag) => [flag.code, flag.severity])).toEqual([
      ["lookalike", "warn"], ["not_daily", "warn"], ["no_audio", "warn"],
    ]);
  });
  it("asks for the doctor's words when a line cannot be spoken", () => {
    const cream = line({ medicine_generic: "Clotrimazole", form: "cream", strength: "1%", dose_qty: null, food: null });
    expect(missingFields(cream)).toEqual(["source_text"]);
    expect(codes({ ...cream, source_text: "Apply a thin layer" })).toEqual(["no_audio"]);
  });
});

describe("editing", () => {
  const dictated = line({ medicine_generic: "Amoxicillin", form: "capsule", source_text: "Amoxicillin 500 mg" });
  it("drops the dictated words when the medicine changes", () => {
    expect(applyEdit(dictated, { ...dictated, medicine_generic: "Azithromycin" }).source_text).toBeNull();
    expect(applyEdit(dictated, { ...dictated, schedule: { ...dictated.schedule, night: true } }).source_text).toBeNull();
  });
  it("keeps them when an empty field is filled in or the doctor rewrites them", () => {
    const blank = { ...dictated, food: null };
    expect(applyEdit(blank, { ...blank, food: "after" }).source_text).toBe("Amoxicillin 500 mg");
    expect(applyEdit(dictated, { ...dictated, strength: "250 mg", source_text: "New words" }).source_text).toBe("New words");
  });
});

describe("details the doctor did not say", () => {
  type Raw = Parameters<typeof groundItem>[0];
  const raw = (changes: Partial<Raw>, quotes: Partial<Raw["quotes"]> = {}): Raw => ({
    medicine: "Azithromycin", strength: null, form: null, dose_qty: null, times: null, food: null, duration_days: null,
    as_needed: null, as_needed_reason: null, source_text: "Azithromycin", ...changes,
    quotes: { medicine: "Azithromycin", strength: null, form: null, dose_qty: null, times: null, food: null, duration_days: null, as_needed: null, ...quotes },
  });

  it("keeps details that are quoted from the dictation", () => {
    const said = "Azithromycin 500 mg tablet, 1 tablet in the morning after food for 3 days";
    const item = groundItem(
      raw(
        { strength: "500 mg", form: "tablet", dose_qty: 1, times: ["morning"], food: "after", duration_days: 3, source_text: said },
        { strength: "500 mg", form: "tablet", dose_qty: "1 tablet", times: "in the morning", food: "after food", duration_days: "for 3 days" },
      ),
      said,
    );
    expect(item).toEqual(line({ source_text: said }));
  });

  it("removes a detail with no quote, or with a quote that was never said", () => {
    const item = groundItem(
      raw({ strength: "500 mg", food: "after", duration_days: 5 }, { strength: "500 mg", duration_days: "for 5 days" }),
      "Azithromycin",
    );
    expect(item).toEqual({ ...emptyFields(), medicine_generic: "Azithromycin", source_text: "Azithromycin" });
  });

  it("does not turn twice a day into chosen times", () => {
    const item = groundItem(raw({ times: ["morning", "night"] }, { times: "twice a day" }), "Azithromycin twice a day");
    expect(item.schedule).toEqual(emptyFields().schedule);
  });

  it("reads 1-0-1 as morning and night, and nothing more", () => {
    const item = groundItem(raw({ times: ["morning", "afternoon", "night"] }, { times: "1-0-1" }), "Azithromycin 1-0-1");
    expect(item.schedule).toEqual({ morning: true, afternoon: false, evening: false, night: true });
  });

  it("rejects numbers that do not match the quote", () => {
    const item = groundItem(raw({ strength: "250 mg", duration_days: 10 }, { strength: "500 mg", duration_days: "3 days" }), "Azithromycin 500 mg 3 days");
    expect([item.strength, item.duration_days]).toEqual([null, null]);
  });

  it("accepts weeks as days, and does not read a teaspoon as millilitres", () => {
    const week = groundItem(raw({ duration_days: 14 }, { duration_days: "2 weeks" }), "Azithromycin 2 weeks");
    expect(week.duration_days).toBe(14);
    const inflated = groundItem(raw({ duration_days: 49 }, { duration_days: "7 days" }), "Azithromycin 7 days");
    expect(inflated.duration_days).toBeNull();
    const hindi = groundItem(raw({ duration_days: 7 }, { duration_days: "एक हफ़्ते" }), "Azithromycin एक हफ़्ते तक");
    expect(hindi.duration_days).toBe(7);
    const doubled = groundItem(raw({ form: "tablet", dose_qty: 2 }, { form: "tablet", dose_qty: "one tablet" }), "Azithromycin one tablet");
    expect(doubled.dose_qty).toBeNull();
    const syrup = groundItem(raw({ form: "syrup", dose_qty: 1 }, { form: "syrup", dose_qty: "1 teaspoon" }), "Azithromycin syrup 1 teaspoon");
    expect(syrup.dose_qty).toBeNull();
  });

  it("works on Hindi dictation", () => {
    const said = "Azithromycin 500 mg गोली, एक गोली सुबह खाने के बाद 3 दिन तक";
    const item = groundItem(
      raw(
        { strength: "500 mg", form: "tablet", dose_qty: 1, times: ["morning"], food: "after", duration_days: 3 },
        { strength: "500 mg", form: "गोली", dose_qty: "एक गोली", times: "सुबह", food: "खाने के बाद", duration_days: "3 दिन" },
      ),
      said,
    );
    expect(item).toEqual(line({ source_text: "Azithromycin" }));
  });

  it("keeps an unknown medicine name exactly as spoken", () => {
    const item = groundItem(raw({ medicine: "Azithromicin" }), "Azithromicin 500 mg");
    expect(item.medicine_generic).toBe("Azithromicin");
  });
});

describe("advice and vocabulary", () => {
  it("keeps doses and medicines out of machine-translated advice", () => {
    for (const text of ["Take 2 tablets", "Paracetamol if needed", "Give Dolo at night", "रोज़ एक गोली लें", "5 ml daily"]) {
      expect(adviceDosageProblem(text), text).not.toBeNull();
    }
    for (const text of ["Drink plenty of water", "Do not chew pan", "Come back in 3 days"]) expect(adviceDosageProblem(text), text).toBeNull();
  });

  it("gives Dictate a shortlist with recent medicines first, never the whole list", () => {
    const names = MEDICINES.reduce((total, medicine) => total + 1 + medicine.brands.length, 0);
    const shortlist = vocabularyFor("general", ["Warfarin"]);
    expect(shortlist[0]?.word).toBe("Warfarin");
    expect(shortlist.length).toBeLessThanOrEqual(VOCABULARY_LIMIT);
    expect(shortlist.length).toBeLessThan(names);
    expect(vocabularyFor("dermatology", []).map((entry) => entry.word)).not.toContain("Metformin");
  });
});
