import { fitsTemplate } from "@/lib/templates/line";
import { saysNotDaily } from "./frequency";
import { findMedicine, strengthsFor } from "./medicines";
import { chosenTimes, type Allergy, type Form, type RxFields, type RxFlag } from "./types";

const ORAL: readonly Form[] = ["tablet", "capsule", "syrup", "suspension", "sachet"];
const MEASURED: readonly Form[] = [...ORAL, "inhaler", "eye drops", "nasal spray"];

export interface CheckContext {
  others: readonly Pick<RxFields, "medicine_generic">[];
  allergies: readonly Allergy[];
  corrections: readonly { heard: string; wrote: string }[];
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

function missing(field: keyof RxFields, message: string): RxFlag {
  return { code: "missing", severity: "block", field, message };
}

function requiredFieldFlags(item: RxFields): RxFlag[] {
  const flags: RxFlag[] = [];
  const { form } = item;
  const irregular = saysNotDaily(item.source_text);
  if (!item.strength) flags.push(missing("strength", "Strength was not said. Choose it."));
  if (!form) flags.push(missing("form", "Form was not said. Choose it."));
  if (form && MEASURED.includes(form) && item.dose_qty === null) {
    flags.push(missing("dose_qty", "Amount per dose was not said. Enter it."));
  }
  if (form !== "injection" && !irregular) {
    if (chosenTimes(item.schedule).length === 0 && !item.as_needed) {
      flags.push(missing("schedule", "Time of day was not said. Choose it."));
    }
    if (item.duration_days === null && !item.as_needed) {
      flags.push(missing("duration_days", "Number of days was not said. Enter it."));
    }
  }
  if (form && ORAL.includes(form) && item.food === null) {
    flags.push(missing("food", "Before or after food was not said. Choose it."));
  }
  if (item.as_needed && !item.as_needed_reason) {
    flags.push(missing("as_needed_reason", "Say what the medicine is needed for."));
  }
  return flags;
}

function allergyFlags(generic: string, classes: readonly string[], allergies: readonly Allergy[]): RxFlag[] {
  return allergies.flatMap((allergy): RxFlag[] => {
    if (allergy.matches === null) {
      return [
        {
          code: "allergy_unchecked",
          severity: "warn",
          message: `The app cannot check the allergy "${allergy.label}". Check it yourself.`,
        },
      ];
    }
    const conflict = same(allergy.matches, generic) || classes.some((name) => same(name, allergy.matches ?? ""));
    if (!conflict) return [];
    return [
      {
        code: "allergy",
        severity: "block",
        field: "medicine_generic",
        message: `Allergy conflict: ${generic} belongs to "${allergy.matches}", and this patient reported "${allergy.label}".`,
      },
    ];
  });
}

/** Every check the app makes on one line. Plain code: no model is involved. */
export function checkItem(item: RxFields, context: CheckContext): RxFlag[] {
  const { medicine_generic: name } = item;
  if (!name) return [missing("medicine_generic", "Choose a medicine.")];

  const match = findMedicine(name);
  if (!match || !same(match.medicine.generic, name)) {
    return [
      {
        code: "not_in_list",
        severity: "block",
        field: "medicine_generic",
        message: `"${name}" is not in the medicine list. Choose the right one.`,
      },
    ];
  }

  const { medicine } = match;
  const flags = allergyFlags(medicine.generic, medicine.allergy_classes, context.allergies);

  if (context.others.some((other) => other.medicine_generic && same(other.medicine_generic, medicine.generic))) {
    flags.push({
      code: "duplicate",
      severity: "block",
      field: "medicine_generic",
      message: `${medicine.generic} is already on this prescription. Remove one of them.`,
    });
  }

  flags.push(...requiredFieldFlags(item));

  if (item.form && !medicine.forms.some(({ form }) => form === item.form)) {
    flags.push({
      code: "form_unknown",
      severity: "block",
      field: "form",
      message: `${medicine.generic} is not listed as ${item.form}. Choose another form.`,
    });
  } else if (item.strength && !strengthsFor(medicine, item.form).includes(item.strength)) {
    flags.push({
      code: "strength_unknown",
      severity: "block",
      field: "strength",
      message: `"${item.strength}" is not a listed strength. Choose another strength.`,
    });
  }

  const correction = context.corrections.find(
    ({ heard, wrote }) => !same(heard, wrote) && (same(wrote, medicine.generic) || (item.brand && same(wrote, item.brand))),
  );
  if (correction) {
    flags.push({
      code: "name_corrected",
      severity: "warn",
      field: "medicine_generic",
      message: `Dictate heard "${correction.heard}" and wrote "${correction.wrote}". Check the name.`,
    });
  }

  if (medicine.lookalikes.length > 0) {
    flags.push({
      code: "lookalike",
      severity: "warn",
      field: "medicine_generic",
      message: `Easily confused with ${medicine.lookalikes.join(" or ")}. Check the name.`,
    });
  }

  if (saysNotDaily(item.source_text)) {
    flags.push({
      code: "not_daily",
      severity: "warn",
      field: "schedule",
      message: "This does not sound like a daily medicine. The patient will read your words, with no audio.",
    });
  }

  const complete = !flags.some(({ code }) => code === "missing" || code === "form_unknown" || code === "strength_unknown");
  if (complete && !fitsTemplate(item)) {
    flags.push(
      item.source_text
        ? {
            code: "no_audio",
            severity: "warn",
            field: "source_text",
            message: "No audio for this line. The patient will read your words exactly as written below.",
          }
        : missing("source_text", "This line cannot be spoken. Type the instructions the patient should read."),
    );
  }

  return flags;
}

export const blockingFlags = (flags: readonly RxFlag[]): RxFlag[] =>
  flags.filter((flag) => flag.severity === "block" && !flag.override_reason);
