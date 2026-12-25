import type { RxFields } from "./types";

const CLINICAL = [
  "medicine_generic", "brand", "strength", "form", "dose_qty", "food", "duration_days", "as_needed", "as_needed_reason",
] as const satisfies readonly (keyof RxFields)[];

/**
 * Applies an edit. The dictated wording may be shown to the patient, so it is dropped when a
 * detail it already contained is replaced. Filling an empty field leaves it alone.
 */
export function applyEdit(before: RxFields, after: RxFields): RxFields {
  if (after.source_text !== before.source_text || before.source_text === null) return after;
  const replaced = CLINICAL.some(
    (field) => before[field] !== null && before[field] !== false && before[field] !== after[field],
  );
  const scheduleReplaced =
    Object.values(before.schedule).some(Boolean) && JSON.stringify(before.schedule) !== JSON.stringify(after.schedule);
  return replaced || scheduleReplaced ? { ...after, source_text: null } : after;
}
