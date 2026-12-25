"use client";

import { useEffect, useState } from "react";
import type { LanguageCode } from "@/lib/languages";
import type { PrescriptionView } from "@/lib/prescription-view";
import type { AllergySuggestion } from "@/lib/rx/allergies";
import { ALLERGY_CLASSES, MEDICINES } from "@/lib/rx/medicines";
import { callApi, errorText } from "../api";
import { Button, Card, Field, InLanguage, inputClass, Notice, StatusLabel, Working } from "../ui";

interface AllergyCardProps {
  visitId: string;
  patientName: string;
  patientLanguage: LanguageCode;
  view: PrescriptionView;
  canSuggest: boolean;
  onView: (view: PrescriptionView) => void;
}

export function AllergyCard({ visitId, patientName, patientLanguage, view, canSuggest, onView }: AllergyCardProps) {
  const base = `/api/clinic/visits/${visitId}/allergies`;
  const confirmed = view.allergyStatus !== "unconfirmed";
  const [editing, setEditing] = useState(!confirmed);
  const [labels, setLabels] = useState<string[]>(view.allergies.map((allergy) => allergy.label));
  const [quotes, setQuotes] = useState<AllergySuggestion[]>([]);
  const [suggesting, setSuggesting] = useState(canSuggest && !confirmed);
  const [suggestProblem, setSuggestProblem] = useState("");
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");

  useEffect(() => {
    if (!canSuggest || confirmed) return;
    let cancelled = false;
    callApi<{ suggestions: AllergySuggestion[] }>("POST", `${base}/suggest`).then(
      ({ suggestions }) => {
        if (cancelled) return;
        setQuotes(suggestions);
        setLabels((known) => [...new Set([...known, ...suggestions.map((suggestion) => suggestion.label)])]);
        setSuggesting(false);
      },
      (error: unknown) => {
        if (cancelled) return;
        setSuggestProblem(errorText(error));
        setSuggesting(false);
      },
    );
    return () => {
      cancelled = true;
    };
    // Runs once when the screen opens. Later confirmations must not bring old suggestions back.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function save(next: string[]) {
    setBusy(true);
    setProblem("");
    try {
      onView(await callApi<PrescriptionView>("PUT", base, { labels: next }));
      setLabels(next);
      setEditing(false);
    } catch (error) {
      setProblem(errorText(error));
    }
    setBusy(false);
  }

  function add() {
    const label = typed.trim();
    if (label && !labels.some((known) => known.toLowerCase() === label.toLowerCase())) setLabels([...labels, label]);
    setTyped("");
  }

  if (!editing) {
    return (
      <Card aria-labelledby="allergy-heading" className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 id="allergy-heading" className="text-card font-semibold">
            Allergies: {view.allergies.length > 0 ? view.allergies.map((allergy) => allergy.label).join(", ") : "none reported"}
          </h2>
          <StatusLabel tone="success">Confirmed by the doctor</StatusLabel>
        </div>
        <Button variant="secondary" icon="edit" onClick={() => setEditing(true)} className="self-start">
          Change
        </Button>
      </Card>
    );
  }

  return (
    <Card aria-labelledby="allergy-heading" className="flex flex-col gap-4">
      <div>
        <h2 id="allergy-heading" className="text-card font-semibold">
          What is {patientName} allergic to?
        </h2>
        <p className="text-small text-muted">Confirm this before approving any medicine.</p>
      </div>
      {suggesting && <Working>Looking for allergies in the conversation…</Working>}
      {suggestProblem && (
        <Notice tone="warning" title="The conversation was not searched" live>
          {suggestProblem} Ask the patient and add any allergy below.
        </Notice>
      )}
      {labels.length > 0 && (
        <ul className="flex flex-col divide-y divide-line border-y border-line">
          {labels.map((label) => {
            const quote = quotes.find((suggestion) => suggestion.label === label)?.quote;
            return (
              <li key={label} className="flex items-center justify-between gap-2 py-2">
                <div className="min-w-0">
                  <p className="break-words font-semibold">{label}</p>
                  {quote && (
                    <p className="break-words text-small text-muted">
                      Patient said: <InLanguage code={patientLanguage}>{quote}</InLanguage>
                    </p>
                  )}
                </div>
                <Button variant="quiet" aria-label={`Remove ${label}`} onClick={() => setLabels(labels.filter((known) => known !== label))}>
                  Remove
                </Button>
              </li>
            );
          })}
        </ul>
      )}
      <form
        className="flex items-end gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          add();
        }}
      >
        <Field label="Add an allergy" className="flex-1">
          {(field) => (
            <input
              {...field}
              list="allergy-names"
              maxLength={80}
              autoComplete="off"
              className={inputClass}
              value={typed}
              onChange={(event) => setTyped(event.target.value)}
            />
          )}
        </Field>
        <datalist id="allergy-names">
          {[...ALLERGY_CLASSES, ...MEDICINES.map((medicine) => medicine.generic)].map((name) => (
            <option key={name} value={name} />
          ))}
        </datalist>
        <Button type="submit" variant="secondary" disabled={!typed.trim()} className="h-12">
          Add
        </Button>
      </form>
      {problem && (
        <Notice tone="error" title="Not saved" live>
          {problem}
        </Notice>
      )}
      {labels.length > 0 ? (
        <Button busy={busy} icon="check" onClick={() => save(labels)}>
          Confirm {labels.length === 1 ? "this allergy" : `these ${labels.length} allergies`}
        </Button>
      ) : (
        <Button variant="secondary" busy={busy} disabled={suggesting} onClick={() => save([])}>
          None reported
        </Button>
      )}
    </Card>
  );
}
