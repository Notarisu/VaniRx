"use client";

import { useState } from "react";
import { languageName, type LanguageCode } from "@/lib/languages";
import type { PrescriptionView } from "@/lib/prescription-view";
import type { PrescriptionRow } from "@/lib/db/records";
import { callApi, errorText } from "../api";
import { Button, Card, Field, InLanguage, inputClass, Notice, StatusLabel } from "../ui";

interface AdviceCardProps {
  visitId: string;
  prescription: PrescriptionRow;
  doctorLanguage: LanguageCode;
  patientLanguage: LanguageCode;
  onView: (view: PrescriptionView) => void;
}

export function AdviceCard({ visitId, prescription, doctorLanguage, patientLanguage, onView }: AdviceCardProps) {
  const base = `/api/clinic/visits/${visitId}/advice`;
  const saved = prescription.advice_text ?? "";
  const [text, setText] = useState(saved);
  const [busy, setBusy] = useState<"check" | "approve" | null>(null);
  const [problem, setProblem] = useState("");
  const changed = text.trim() !== saved;
  const translate = doctorLanguage !== patientLanguage;

  async function run(kind: "check" | "approve", work: () => Promise<PrescriptionView>) {
    setBusy(kind);
    setProblem("");
    try {
      onView(await work());
    } catch (error) {
      setProblem(errorText(error));
    }
    setBusy(null);
  }

  return (
    <Card aria-labelledby="advice-heading" className="flex flex-col gap-4">
      <div>
        <h2 id="advice-heading" className="text-card font-semibold">
          General advice (optional)
        </h2>
        <p className="text-small text-muted">
          Rest, food or when to come back. Medicines and doses belong in the lines above.
        </p>
      </div>
      <Field label={`Advice in ${languageName(doctorLanguage)}`}>
        {(field) => (
          <textarea
            {...field}
            rows={3}
            maxLength={600}
            lang={doctorLanguage}
            className={`${inputClass} h-auto py-2`}
            value={text}
            onChange={(event) => setText(event.target.value)}
          />
        )}
      </Field>
      {!changed && prescription.advice_translation && (
        <div className="rounded-button bg-panel p-4">
          <p className="text-label font-medium text-muted">In {languageName(patientLanguage)}</p>
          <InLanguage as="p" code={patientLanguage} className="break-words font-semibold">
            {prescription.advice_translation}
          </InLanguage>
          {prescription.advice_back_translation && (
            <p className="mt-2 text-small text-muted">
              Translated back: <InLanguage code={doctorLanguage}>{prescription.advice_back_translation}</InLanguage>
            </p>
          )}
        </div>
      )}
      {!changed && prescription.advice_status === "flagged" && (
        <Notice tone="error" title="Please reword this advice" live>
          <ul className="list-disc pl-4">
            {prescription.advice_flags.map((flag) => (
              <li key={flag.code}>{flag.message}</li>
            ))}
          </ul>
        </Notice>
      )}
      {problem && (
        <Notice tone="error" title="Not saved" live>
          {problem}
        </Notice>
      )}
      {changed ? (
        <Button
          variant="secondary"
          className="self-start"
          busy={busy === "check"}
          onClick={() => run("check", () => callApi("PUT", base, { text: text.trim() }))}
        >
          {busy === "check" ? "Checking…" : !text.trim() ? "Remove advice" : translate ? "Translate and check" : "Save advice"}
        </Button>
      ) : prescription.advice_approved_at ? (
        <StatusLabel tone="success">Advice approved</StatusLabel>
      ) : (
        prescription.advice_status === "passed" && (
          <Button className="self-start" icon="check" busy={busy === "approve"} onClick={() => run("approve", () => callApi("POST", `${base}/approve`))}>
            Approve advice
          </Button>
        )
      )}
    </Card>
  );
}
