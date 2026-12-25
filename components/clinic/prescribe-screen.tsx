"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import type { DoctorRow, ItemRow, PatientRow, PrescriptionRow } from "@/lib/db/records";
import { MAX_DICTATION_CLIPS } from "@/lib/config";
import { languageName } from "@/lib/languages";
import type { PrescriptionView } from "@/lib/prescription-view";
import type { DictationEvent } from "@/lib/prescriptions";
import type { RecordedLanguage } from "@/lib/recorded-lines";
import type { CheckContext } from "@/lib/rx/checks";
import { callApi, errorText, uploadClips } from "../api";
import { Icon } from "../icons";
import { StepNav } from "../shell";
import { Button, Card, Notice, Working } from "../ui";
import { AdviceCard } from "./advice-card";
import { AllergyCard } from "./allergy-card";
import { DictationResult } from "./dictation-result";
import { MedicineLine, type MedicineLineProps } from "./medicine-line";
import { rememberLink } from "./patient-link";
import { RecordButton, RecordModeSwitch } from "./record-button";

const STAGES = {
  uploading: "Sending the recording…",
  listening: "Writing down the dictation…",
  drafting: "Filling in the prescription…",
};

interface PrescribeScreenProps {
  visitId: string;
  doctor: DoctorRow;
  patient: PatientRow;
  initialView: PrescriptionView;
  patientHasSpoken: boolean;
  recorded: RecordedLanguage | null;
}

function Line({
  items,
  prescription,
  view,
  ...props
}: Omit<MedicineLineProps, "context" | "allergiesConfirmed"> & {
  items: ItemRow[];
  prescription: PrescriptionRow;
  view: PrescriptionView;
}) {
  const { item } = props;
  const context = useMemo<CheckContext>(
    () => ({
      others: items.filter((other) => other.id !== item.id),
      allergies: view.allergies,
      corrections: prescription.dictations.flatMap((dictation) => dictation.corrections),
    }),
    [items, item.id, view.allergies, prescription.dictations],
  );
  return <MedicineLine {...props} context={context} allergiesConfirmed={view.allergyStatus !== "unconfirmed"} />;
}

export function PrescribeScreen({ visitId, doctor, patient, initialView, patientHasSpoken, recorded }: PrescribeScreenProps) {
  const router = useRouter();
  const base = `/api/clinic/visits/${visitId}`;
  const [view, setView] = useState(initialView);
  const [stage, setStage] = useState<keyof typeof STAGES | null>(null);
  const [mode, setMode] = useState<"hold" | "tap">("hold");
  const [problem, setProblem] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState<"add" | "finish" | "discard" | null>(null);
  const [finishProblem, setFinishProblem] = useState("");
  const { prescription, items } = view;
  if (!prescription) return null;

  const latest = prescription.dictations.at(-1);
  const approvedCount = items.filter((item) => item.approved_at).length;
  const todo = [
    { done: view.allergyStatus !== "unconfirmed", text: "Allergies confirmed" },
    {
      done: items.length > 0 && approvedCount === items.length,
      text: items.length === 0 ? "At least one medicine" : `${approvedCount} of ${items.length} medicines approved`,
    },
    ...(prescription.advice_text ? [{ done: prescription.advice_approved_at !== null, text: "Advice approved" }] : []),
  ];
  const ready = todo.every(({ done }) => done);

  async function sendDictation(clips: Blob[]) {
    setProblem("");
    setNote("");
    setStage("uploading");
    try {
      let result: Extract<DictationEvent, { type: "done" }> | null = null;
      await uploadClips<DictationEvent>(`${base}/dictate`, clips, {}, (event) => {
        if (event.type === "stage") setStage(event.stage);
        if (event.type === "done") result = event;
      });
      const { added, formFailed } = result ?? { added: 0, formFailed: false };
      if (formFailed) setNote("The form could not be filled in from this dictation. An empty line is open below for you to complete.");
      else if (added === 0) setNote("No medicine was found in this dictation. Dictate again, or add a medicine by hand.");
      setView(await callApi<PrescriptionView>("GET", `${base}/items`));
    } catch (error) {
      setProblem(errorText(error));
    }
    setStage(null);
  }

  async function addLine() {
    setBusy("add");
    setProblem("");
    try {
      setView(await callApi<PrescriptionView>("POST", `${base}/items`));
    } catch (error) {
      setProblem(errorText(error));
    }
    setBusy(null);
  }

  async function finish() {
    setBusy("finish");
    setFinishProblem("");
    try {
      const { token } = await callApi<{ token: string | null }>("POST", `${base}/approve`);
      if (token) rememberLink(visitId, token);
      router.push(`/clinic/${visitId}/ready`);
    } catch (error) {
      setFinishProblem(errorText(error));
      setBusy(null);
    }
  }

  async function discard() {
    setBusy("discard");
    setFinishProblem("");
    try {
      await callApi("DELETE", `${base}/revision`);
      router.push(`/clinic/${visitId}/ready`);
    } catch (error) {
      setFinishProblem(errorText(error));
      setBusy(null);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <StepNav current="Prescribe" links={{ Talk: `/clinic/${visitId}` }} />
      <div>
        <h1 className="text-title font-bold">Prescription for {patient.name}</h1>
        <p className="text-muted">
          {[patient.age === null ? "" : `${patient.age} years`, `Speaks ${languageName(patient.language)}`].filter(Boolean).join(" · ")}
        </p>
      </div>
      {prescription.version > 1 && (
        <Notice tone="warning" title={`You are changing an approved prescription (version ${prescription.version})`}>
          <p>The patient cannot see the old instructions until you approve this version.</p>
          <Button variant="quiet" className="-ml-4" busy={busy === "discard"} onClick={discard}>
            Discard the changes and keep the old version
          </Button>
        </Notice>
      )}

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_360px] lg:gap-8">
        <div className="contents lg:col-start-2 lg:row-start-1 lg:flex lg:flex-col lg:gap-6">
          <AllergyCard
            visitId={visitId}
            patientName={patient.name}
            patientLanguage={patient.language}
            view={view}
            canSuggest={patientHasSpoken}
            onView={setView}
          />
          <Card aria-labelledby="finish-heading" className="order-last flex flex-col gap-4">
            <h2 id="finish-heading" className="text-card font-semibold">
              Before the patient sees it
            </h2>
            <ul className="flex flex-col gap-2">
              {todo.map(({ done, text }) => (
                <li key={text} className="flex items-center gap-2">
                  {done ? (
                    <Icon name="check" className="size-5 text-success" />
                  ) : (
                    <span aria-hidden="true" className="size-5 shrink-0 rounded-full border-2 border-muted" />
                  )}
                  <span>
                    {text}
                    <span className="sr-only">{done ? " (done)" : " (still to do)"}</span>
                  </span>
                </li>
              ))}
            </ul>
            {finishProblem && (
              <Notice tone="error" title="Not approved" live>
                {finishProblem}
              </Notice>
            )}
            <Button size="large" disabled={!ready || busy !== null} busy={busy === "finish"} onClick={finish}>
              Approve prescription
            </Button>
          </Card>
        </div>

        <div className="flex min-w-0 flex-col gap-6 lg:col-start-1 lg:row-start-1">
          <Card aria-labelledby="dictate-heading" className="flex flex-col gap-4">
            <div>
              <h2 id="dictate-heading" className="text-card font-semibold">
                Dictate in {languageName(doctor.language)}
              </h2>
              <p className="text-small text-muted">
                Say the medicine, strength, form, amount, times, food and days. Anything you leave out is asked for.
              </p>
            </div>
            <div>
              <RecordButton
                label={prescription.dictations.length > 0 ? "Dictate more" : "Dictate"}
                detail={mode === "hold" ? "Hold and speak" : "Tap and speak"}
                mode={mode}
                maxClips={MAX_DICTATION_CLIPS}
                disabled={stage !== null}
                onClips={(clips) => void sendDictation(clips)}
                onProblem={setProblem}
              />
              <RecordModeSwitch mode={mode} onChange={setMode} />
            </div>
            {stage && <Working>{STAGES[stage]}</Working>}
            {problem && (
              <Notice tone="error" title="That did not work" live>
                {problem}
              </Notice>
            )}
            {note && (
              <Notice tone="warning" live>
                {note}
              </Notice>
            )}
            {latest && <DictationResult dictation={latest} language={doctor.language} />}
            {prescription.dictations.length > 1 && (
              <details className="group">
                <summary className="flex min-h-11 items-center gap-2 font-semibold text-primary">
                  Earlier dictations
                  <Icon name="chevron" className="size-5 group-open:rotate-180" />
                </summary>
                <div className="flex flex-col gap-6">
                  {prescription.dictations.slice(0, -1).map((dictation, index) => (
                    <DictationResult key={index} dictation={dictation} language={doctor.language} />
                  ))}
                </div>
              </details>
            )}
          </Card>

          {items.map((item, index) => (
            <Line
              key={item.id}
              visitId={visitId}
              number={index + 1}
              item={item}
              items={items}
              prescription={prescription}
              view={view}
              doctorLanguage={doctor.language}
              patientLanguage={patient.language}
              recorded={recorded}
              onView={setView}
            />
          ))}
          <Button variant="secondary" icon="plus" busy={busy === "add"} onClick={addLine} className="self-start">
            Add a medicine by hand
          </Button>
          <AdviceCard
            visitId={visitId}
            prescription={prescription}
            doctorLanguage={doctor.language}
            patientLanguage={patient.language}
            onView={setView}
          />
        </div>
      </div>
    </div>
  );
}
