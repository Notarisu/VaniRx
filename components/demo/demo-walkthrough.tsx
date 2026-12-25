"use client";

import { useEffect, useRef, useState } from "react";
import type { DemoRun } from "@/lib/demo/types";
import { languageName } from "@/lib/languages";
import { chosenTimes, type RxFields } from "@/lib/rx/types";
import { en } from "@/lib/templates/en";
import { buildInstruction } from "@/lib/templates/line";
import { DictationResult } from "../clinic/dictation-result";
import { MedicineCard, type ScreenText } from "../patient/medicine-card";
import { StepNav, type Step } from "../shell";
import { TurnCard } from "../turn-card";
import { Button, Card, InLanguage, LinkButton, Notice, StatusLabel } from "../ui";
import { usePlayback } from "../use-playback";

const LABELS = {
  scripted: "Scripted example",
  recorded: "Recorded run with an invented patient and synthetic voices",
};

const SCENES: { step: Step; title: string; next: string }[] = [
  { step: "Talk", title: "The patient mentions an allergy", next: "Next: the doctor dictates" },
  { step: "Prescribe", title: "The app stops a risky medicine", next: "Next: the doctor changes it" },
  { step: "Prescribe", title: "The doctor chooses another and approves it", next: "Next: what the patient hears" },
  { step: "Explain", title: "The patient hears it in their language", next: "" },
];

const FOOD = { before: "Before food", after: "After food", with: "With food", any: "Any time" };

function LineDetails({ fields }: { fields: RxFields }) {
  const details: [string, string][] = [
    ["Form", fields.form ?? "Not said"],
    ["Amount each time", fields.dose_qty === null ? "Not said" : String(fields.dose_qty)],
    ["When", chosenTimes(fields.schedule).join(", ") || "Not said"],
    ["Food", fields.food ? FOOD[fields.food] : "Not said"],
    ["Days", fields.duration_days === null ? "Not said" : String(fields.duration_days)],
  ];
  return (
    <dl className="grid grid-cols-2 gap-4 sm:grid-cols-5">
      {details.map(([name, value]) => (
        <div key={name}>
          <dt className="text-label font-medium text-muted">{name}</dt>
          <dd className="font-semibold first-letter:uppercase">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function DemoWalkthrough({ run, text, reviewed }: { run: DemoRun; text: ScreenText; reviewed: boolean }) {
  const [scene, setScene] = useState(0);
  const [failed, setFailed] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);
  const { playing, play, stop } = usePlayback();
  const { doctor, patient, drafted, approved, dictation, allergy } = run;
  const current = SCENES[scene] ?? SCENES[0]!;

  useEffect(() => {
    if (moved.current) heading.current?.focus();
  }, [scene]);

  function go(next: number) {
    stop();
    setFailed(false);
    moved.current = true;
    setScene(next);
  }

  function toggle(id: string, source: string) {
    if (playing === id) return stop();
    setFailed(false);
    play(id, source).catch(() => setFailed(true));
  }

  const listen = (id: string, source: string | null, label: string) =>
    source && (
      <Button variant="secondary" icon={playing === id ? "stop" : "play"} onClick={() => toggle(id, source)} className="self-start">
        {playing === id ? "Stop" : label}
      </Button>
    );

  const conflict = run.draftedFlags.filter((flag) => flag.code === "allergy");
  const { instructionAudio } = run;

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
        <StepNav current={current.step} />
        <StatusLabel tone="info">{LABELS[run.kind]}</StatusLabel>
      </div>
      <div>
        <h1 ref={heading} tabIndex={-1} className="text-title font-bold outline-none">
          {current.title}
        </h1>
        <p className="text-muted">
          {doctor.name} speaks {languageName(doctor.language)}. {patient.name}, an invented patient, speaks{" "}
          {languageName(patient.language)}.
        </p>
      </div>

      {scene === 0 &&
        run.turns.map((turn, index) => {
          const [from, to] = turn.speaker === "doctor" ? [doctor, patient] : [patient, doctor];
          return (
            <div key={index} className="flex flex-col gap-2">
              <TurnCard turn={{ ...turn, phrase_id: null, source_language: from.language, target_language: to.language }} />
              {(turn.spokenAudio || turn.translatedAudio) && (
                <div className="flex flex-wrap gap-2">
                  {listen(`spoken-${index}`, turn.spokenAudio, `Hear the ${turn.speaker}`)}
                  {listen(`translated-${index}`, turn.translatedAudio, `Hear the ${languageName(to.language)} translation`)}
                </div>
              )}
            </div>
          );
        })}

      {scene === 1 && (
        <>
          <Card aria-labelledby="demo-allergy" className="flex flex-col gap-1">
            <h2 id="demo-allergy" className="text-card font-semibold">
              Allergies: {allergy.label}
            </h2>
            <p className="text-small text-muted">
              Found in the conversation: <InLanguage code={patient.language}>{allergy.quote}</InLanguage>
            </p>
            <StatusLabel tone="success">Confirmed by the doctor</StatusLabel>
          </Card>
          <Card aria-labelledby="demo-dictation" className="flex flex-col gap-4">
            <h2 id="demo-dictation" className="text-card font-semibold">
              The doctor dictates in {languageName(doctor.language)}
            </h2>
            {listen("dictation", dictation.audio, "Hear the dictation")}
            <DictationResult dictation={dictation} language={doctor.language} />
          </Card>
          <Card aria-labelledby="demo-draft" className="flex flex-col gap-4">
            <h2 id="demo-draft" className="text-card font-semibold">
              {drafted.medicine_generic} {drafted.strength}
            </h2>
            {conflict.map((flag) => (
              <Notice key={flag.message} tone="error" title="Allergy conflict: this line cannot be approved">
                {flag.message.replace("Allergy conflict: ", "")}
              </Notice>
            ))}
            <LineDetails fields={drafted} />
          </Card>
        </>
      )}

      {scene === 2 && (
        <Card aria-labelledby="demo-approved" className="flex flex-col gap-4">
          <div>
            <h2 id="demo-approved" className="text-card font-semibold">
              {approved.medicine_generic} {approved.strength}
            </h2>
            <StatusLabel tone="success">Approved by the doctor</StatusLabel>
          </div>
          <LineDetails fields={approved} />
          <div className="rounded-button bg-panel p-4">
            <p className="text-label font-medium text-muted">Built by code from the approved details, not written by AI</p>
            <InLanguage as="p" code={patient.language} className="font-semibold">
              {run.instruction}
            </InLanguage>
            <p className="mt-2 text-small text-muted">{buildInstruction(approved, en)}</p>
          </div>
        </Card>
      )}

      {scene === 3 && (
        <>
          <MedicineCard
            fields={approved}
            explanation={{ kind: "synthetic", text: run.instruction }}
            language={patient.language}
            text={text}
            playback={
              instructionAudio
                ? { state: playing === "instruction" ? "playing" : "idle", onPress: () => toggle("instruction", instructionAudio) }
                : null
            }
          />
          {!reviewed && <StatusLabel tone="warning">Draft wording, not yet checked by a fluent speaker</StatusLabel>}
          {!instructionAudio && <p className="text-muted">This written example has no sound. In a real visit the patient presses play here.</p>}
        </>
      )}

      {failed && (
        <Notice tone="error" title="The audio did not play" live>
          Try again.
        </Notice>
      )}

      <div className="flex flex-col gap-4 sm:flex-row">
        {scene < SCENES.length - 1 ? (
          <Button size="large" onClick={() => go(scene + 1)}>
            {current.next}
          </Button>
        ) : (
          <LinkButton href="/clinic" size="large" prefetch={false}>
            Open clinic
          </LinkButton>
        )}
        {scene > 0 && (
          <Button size="large" variant="secondary" onClick={() => go(scene - 1)}>
            Back
          </Button>
        )}
      </div>
    </div>
  );
}
