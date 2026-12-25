"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { ItemRow } from "@/lib/db/records";
import { explainLine } from "@/lib/explain";
import { languageName, type LanguageCode } from "@/lib/languages";
import type { PrescriptionView } from "@/lib/prescription-view";
import type { RecordedLanguage } from "@/lib/recorded-lines";
import { blockingFlags, checkItem, type CheckContext } from "@/lib/rx/checks";
import { applyEdit } from "@/lib/rx/edit";
import { findMedicine, strengthsFor, topMatches, type MedicineMatch } from "@/lib/rx/medicines";
import { findReason, REASON_IDS, REASONS } from "@/lib/rx/reasons";
import { emptyFields, FORMS, TIMES, type Food, type Form, type RxFields } from "@/lib/rx/types";
import { en } from "@/lib/templates/en";
import { buildInstruction } from "@/lib/templates/line";
import { callApi, errorText } from "../api";
import { Button, Card, Field, FieldNote, InLanguage, inputClass, Notice, StatusLabel, ToggleButton } from "../ui";
import { Icon } from "../icons";
import { MedicineSearch } from "./medicine-search";

const SAVE_DELAY_MS = 600;

const FOOD_CHOICES: [Food, string][] = [
  ["before", "Before food"],
  ["after", "After food"],
  ["with", "With food"],
  ["any", "Any time"],
];
const TIME_NAMES = { morning: "Morning", afternoon: "Afternoon", evening: "Evening", night: "Night" };
const UNITS: Partial<Record<Form, string>> = {
  tablet: "tablets", capsule: "capsules", syrup: "ml", suspension: "ml", sachet: "sachets", inhaler: "puffs",
  "eye drops": "drops", "nasal spray": "sprays",
};
const NO_AMOUNT: readonly (Form | null)[] = ["cream", "ointment", "gel", "injection"];

const fieldsOf = (item: ItemRow): RxFields => ({
  medicine_generic: item.medicine_generic,
  brand: item.brand,
  strength: item.strength,
  form: item.form,
  dose_qty: item.dose_qty,
  schedule: item.schedule,
  food: item.food,
  duration_days: item.duration_days,
  as_needed: item.as_needed,
  as_needed_reason: item.as_needed_reason,
  source_text: item.source_text,
});

export interface MedicineLineProps {
  visitId: string;
  number: number;
  item: ItemRow;
  context: CheckContext;
  allergiesConfirmed: boolean;
  doctorLanguage: LanguageCode;
  patientLanguage: LanguageCode;
  recorded: RecordedLanguage | null;
  onView: (view: PrescriptionView) => void;
}

export function MedicineLine(props: MedicineLineProps) {
  return props.item.approved_at ? <ApprovedLine {...props} /> : <EditableLine {...props} />;
}

function Preview({ fields, props }: { fields: RxFields; props: MedicineLineProps }) {
  const explanation = explainLine(fields, props.patientLanguage, props.recorded);
  if (explanation.kind === "original") {
    return explanation.text ? (
      <div className="rounded-button bg-panel p-4">
        <p className="text-label font-medium text-muted">The patient will read your words, with no audio</p>
        <p className="break-words font-semibold">{explanation.text}</p>
      </div>
    ) : null;
  }
  return (
    <div className="rounded-button bg-panel p-4">
      <p className="text-label font-medium text-muted">The patient will hear, in {languageName(props.patientLanguage)}</p>
      <InLanguage as="p" code={props.patientLanguage} className="break-words font-semibold">
        {explanation.text}
      </InLanguage>
      <p className="mt-2 text-small text-muted">{buildInstruction(fields, en)}</p>
    </div>
  );
}

function ApprovedLine(props: MedicineLineProps) {
  const { visitId, number, item, onView } = props;
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const override = item.flags.find((flag) => flag.override_reason);

  async function reopen() {
    setBusy(true);
    try {
      onView(await callApi("DELETE", `/api/clinic/visits/${visitId}/items/${item.id}/approve`));
    } catch (error) {
      setProblem(errorText(error));
      setBusy(false);
    }
  }

  return (
    <Card aria-labelledby={`line-${item.id}`} className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 id={`line-${item.id}`} className="text-card font-semibold">
            {number}. {item.medicine_generic}
            {item.brand ? ` (${item.brand})` : ""} {item.strength}
          </h3>
          <StatusLabel tone="success">Approved</StatusLabel>
        </div>
        <Button variant="secondary" icon="edit" busy={busy} onClick={reopen}>
          Edit
        </Button>
      </div>
      {override && (
        <Notice tone="warning" title="Allergy conflict approved by the doctor">
          Reason: {override.override_reason}
        </Notice>
      )}
      <Preview fields={fieldsOf(item)} props={props} />
      {problem && (
        <Notice tone="error" live>
          {problem}
        </Notice>
      )}
    </Card>
  );
}

function EditableLine(props: MedicineLineProps) {
  const { visitId, number, item, context, allergiesConfirmed, onView } = props;
  const url = `/api/clinic/visits/${visitId}/items/${item.id}`;
  const [fields, setFields] = useState(() => fieldsOf(item));
  const [saveState, setSaveState] = useState<"saved" | "saving" | "idle">("idle");
  const [busy, setBusy] = useState<"approve" | "remove" | null>(null);
  const [problem, setProblem] = useState("");
  const [overriding, setOverriding] = useState(false);
  const [reason, setReason] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const searchInput = useRef<HTMLInputElement>(null);

  useEffect(() => () => clearTimeout(timer.current), []);

  const flags = useMemo(() => checkItem(fields, context), [fields, context]);
  const allergyFlag = flags.find((flag) => flag.code === "allergy");
  const unlisted = flags.some((flag) => flag.code === "not_in_list");
  const problemFor = (field: keyof RxFields) =>
    flags.find((flag) => flag.field === field && flag.severity === "block" && flag.code !== "allergy")?.message;
  const warnings = flags.filter((flag) => flag.severity === "warn");
  const blockers = blockingFlags(flags).filter((flag) => flag.code !== "allergy");
  const canApprove =
    allergiesConfirmed && blockers.length === 0 && (!allergyFlag || (overriding && reason.trim().length >= 5));

  /** Saves run one after another, so an older edit can never land after a newer one. */
  function enqueue<T>(work: () => Promise<T>): Promise<T> {
    const next = queue.current.then(work, work);
    queue.current = next.catch(() => undefined);
    return next;
  }

  function change(patch: Partial<RxFields>) {
    const next = applyEdit(fields, { ...fields, ...patch });
    setFields(next);
    setProblem("");
    setSaveState("saving");
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      enqueue(() => callApi<PrescriptionView>("PATCH", url, next)).then(
        (view) => {
          onView(view);
          setSaveState("saved");
        },
        (error: unknown) => {
          setProblem(errorText(error));
          setSaveState("idle");
        },
      );
    }, SAVE_DELAY_MS);
  }

  function chooseMedicine({ medicine, brand }: MedicineMatch) {
    setOverriding(false);
    setReason("");
    // Fixing a misheard name keeps the dictated details. A different medicine starts empty,
    // so one medicine's dose can never carry over to another.
    const kept = unlisted ? fields : emptyFields();
    const name = { medicine_generic: medicine.generic, brand };
    if (medicine.generic === fields.medicine_generic) change(name);
    else change({ ...kept, ...name });
  }

  async function approve() {
    clearTimeout(timer.current);
    setBusy("approve");
    setProblem("");
    try {
      const body = { fields, override_reason: allergyFlag && overriding ? reason.trim() : null };
      onView(await enqueue(() => callApi<PrescriptionView>("POST", `${url}/approve`, body)));
    } catch (error) {
      setProblem(errorText(error));
      setBusy(null);
    }
  }

  async function remove() {
    clearTimeout(timer.current);
    setBusy("remove");
    try {
      onView(await enqueue(() => callApi<PrescriptionView>("DELETE", url)));
    } catch (error) {
      setProblem(errorText(error));
      setBusy(null);
    }
  }

  const medicine = findMedicine(fields.medicine_generic)?.medicine;
  const forms = medicine ? medicine.forms.map(({ form }) => form) : FORMS;
  const formOptions = fields.form && !forms.includes(fields.form) ? [...forms, fields.form] : forms;
  const strengths = medicine ? strengthsFor(medicine, fields.form) : [];
  const strengthOptions = fields.strength && !strengths.includes(fields.strength) ? [...strengths, fields.strength] : strengths;
  const reasonId = findReason(fields.as_needed_reason);
  const wordsMatter = flags.some((flag) => flag.field === "source_text" || flag.code === "not_daily");

  return (
    <Card aria-labelledby={`line-${item.id}`} className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id={`line-${item.id}`} className="text-card font-semibold">
          {number}. {fields.medicine_generic ?? "New medicine"}
        </h3>
        <span role="status" className="text-small text-muted">
          {saveState === "saving" ? "Saving…" : saveState === "saved" ? "Draft saved" : ""}
        </span>
      </div>

      {allergyFlag && (
        <div role="alert" className="flex flex-col gap-4 rounded-button border-2 border-error p-4">
          <div>
            <p className="flex items-center gap-2 text-card font-semibold">
              <Icon name="error" className="size-6 text-error" />
              Allergy conflict
            </p>
            <p>{allergyFlag.message.replace("Allergy conflict: ", "")}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => searchInput.current?.focus()} icon="search">
              Choose another medicine
            </Button>
            {!overriding && (
              <Button variant="secondary" onClick={() => setOverriding(true)}>
                Keep it and give a reason
              </Button>
            )}
          </div>
          {overriding && (
            <Field label="Why is this medicine safe for this patient?" hint="At least 5 characters. The reason is logged.">
              {(field) => (
                <input {...field} autoFocus maxLength={300} className={inputClass} value={reason} onChange={(event) => setReason(event.target.value)} />
              )}
            </Field>
          )}
        </div>
      )}

      {fields.source_text && !wordsMatter && (
        <p className="border-l-4 border-line pl-4 text-small">
          <span className="font-semibold">You said: </span>
          <InLanguage code={props.doctorLanguage}>{fields.source_text}</InLanguage>
        </p>
      )}

      <div className="flex flex-col gap-2">
        <Field label="Medicine" problem={problemFor("medicine_generic")}>
          {({ id, "aria-describedby": describedBy }) => (
            <MedicineSearch
              id={id}
              describedBy={describedBy}
              inputRef={searchInput}
              value={fields.brand ? `${fields.medicine_generic} (${fields.brand})` : (fields.medicine_generic ?? "")}
              onChoose={chooseMedicine}
            />
          )}
        </Field>
        {unlisted && fields.medicine_generic && (
          <div role="group" aria-label="Closest names in the list" className="flex flex-col gap-1">
            <p className="text-label font-semibold">Closest names in the list</p>
            <div className="flex flex-wrap gap-2">
              {topMatches(fields.medicine_generic).map((match) => (
                <Button key={match.medicine.generic} variant="secondary" onClick={() => chooseMedicine(match)}>
                  {match.medicine.generic}
                  {match.brand ? ` (${match.brand})` : ""}
                </Button>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Form" problem={problemFor("form")}>
          {(field) => (
            <select
              {...field}
              className={inputClass}
              value={fields.form ?? ""}
              onChange={(event) => change({ form: (event.target.value || null) as Form | null })}
            >
              <option value="">Choose</option>
              {formOptions.map((form) => (
                <option key={form} value={form}>
                  {form.charAt(0).toUpperCase() + form.slice(1)}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field label="Strength" problem={problemFor("strength")}>
          {(field) => (
            <select
              {...field}
              className={inputClass}
              value={fields.strength ?? ""}
              onChange={(event) => change({ strength: event.target.value || null })}
            >
              <option value="">Choose</option>
              {strengthOptions.map((strength) => (
                <option key={strength}>{strength}</option>
              ))}
            </select>
          )}
        </Field>
        {!NO_AMOUNT.includes(fields.form) && (
          <Field
            label={`Amount each time${fields.form && UNITS[fields.form] ? ` (${UNITS[fields.form]})` : ""}`}
            problem={problemFor("dose_qty")}
          >
            {(field) => (
              <input
                {...field}
                type="number"
                inputMode="decimal"
                min={0}
                step="any"
                className={inputClass}
                value={fields.dose_qty ?? ""}
                onChange={(event) => {
                  const amount = event.target.valueAsNumber;
                  change({ dose_qty: amount > 0 && amount <= 1000 ? amount : null });
                }}
              />
            )}
          </Field>
        )}
      </div>

      <fieldset className="flex min-w-0 flex-col gap-1">
        <legend className="mb-1 text-label font-semibold">When to take it</legend>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {TIMES.map((time) => (
            <ToggleButton
              key={time}
              icon={time}
              pressed={fields.schedule[time]}
              onClick={() => change({ schedule: { ...fields.schedule, [time]: !fields.schedule[time] } })}
            >
              {TIME_NAMES[time]}
            </ToggleButton>
          ))}
        </div>
        <FieldNote problem={problemFor("schedule")} />
      </fieldset>

      <fieldset className="flex min-w-0 flex-col gap-1">
        <legend className="mb-1 text-label font-semibold">Food</legend>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {FOOD_CHOICES.map(([food, name]) => (
            <ToggleButton key={food} pressed={fields.food === food} onClick={() => change({ food: fields.food === food ? null : food })}>
              {name}
            </ToggleButton>
          ))}
        </div>
        <FieldNote problem={problemFor("food")} />
      </fieldset>

      <div className="grid items-start gap-4 sm:grid-cols-2">
        <Field label="Number of days" problem={problemFor("duration_days")}>
          {(field) => (
            <input
              {...field}
              type="number"
              inputMode="numeric"
              min={1}
              max={365}
              className={inputClass}
              value={fields.duration_days ?? ""}
              onChange={(event) => {
                const days = event.target.valueAsNumber;
                change({ duration_days: Number.isInteger(days) && days > 0 && days <= 365 ? days : null });
              }}
            />
          )}
        </Field>
        <div className="flex flex-col gap-2">
          <label className="flex min-h-12 items-center gap-2 sm:mt-6">
            <input
              type="checkbox"
              className="size-5 accent-primary"
              checked={fields.as_needed}
              onChange={(event) => change({ as_needed: event.target.checked, as_needed_reason: null })}
            />
            Take only when needed
          </label>
          {fields.as_needed && (
            <Field
              label="Needed for"
              problem={problemFor("as_needed_reason")}
              hint={fields.as_needed_reason && !reasonId ? `You said "${fields.as_needed_reason}". Choose from the list to get audio.` : undefined}
            >
              {(field) => (
                <select
                  {...field}
                  className={inputClass}
                  value={reasonId ?? (fields.as_needed_reason ? "other" : "")}
                  onChange={(event) => {
                    const chosen = REASON_IDS.find((id) => id === event.target.value);
                    change({ as_needed_reason: chosen ? REASONS[chosen].label : null });
                  }}
                >
                  <option value="">Choose</option>
                  {REASON_IDS.map((id) => (
                    <option key={id} value={id}>
                      {REASONS[id].label}
                    </option>
                  ))}
                  {fields.as_needed_reason && !reasonId && <option value="other">{fields.as_needed_reason}</option>}
                </select>
              )}
            </Field>
          )}
        </div>
      </div>

      {wordsMatter && (
        <Field
          label="Instructions the patient will read"
          problem={problemFor("source_text")}
          hint={`This line has no audio. Write it so that the patient, or a pharmacist, can follow it.`}
        >
          {(field) => (
            <textarea
              {...field}
              rows={3}
              maxLength={600}
              className={`${inputClass} h-auto py-2`}
              value={fields.source_text ?? ""}
              onChange={(event) => change({ source_text: event.target.value || null })}
            />
          )}
        </Field>
      )}

      {warnings.length > 0 && (
        <ul className="flex flex-col gap-2">
          {warnings.map((flag) => (
            <li key={flag.code + flag.message}>
              <Notice tone="warning">{flag.message}</Notice>
            </li>
          ))}
        </ul>
      )}

      {blockers.length === 0 && <Preview fields={fields} props={props} />}

      {problem && (
        <Notice tone="error" title="Not saved" live>
          {problem}
        </Notice>
      )}

      <div className="flex flex-col gap-2 border-t border-line pt-4">
        {!canApprove && (
          <p className="text-small text-muted">
            {blockers.length > 0
              ? `${blockers.length} ${blockers.length === 1 ? "detail needs" : "details need"} your attention first.`
              : allergyFlag
                ? "Resolve the allergy conflict first."
                : "Confirm the allergies first."}
          </p>
        )}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Button icon="check" disabled={!canApprove || busy !== null} busy={busy === "approve"} onClick={approve}>
            Approve this medicine
          </Button>
          <Button variant="secondary" icon="trash" disabled={busy !== null} busy={busy === "remove"} onClick={remove}>
            Remove
          </Button>
        </div>
      </div>
    </Card>
  );
}
