"use client";

import { useCallback, useRef, useState } from "react";
import type { DoctorRow, PatientRow, TurnRow } from "@/lib/db/records";
import { MAX_TALK_CLIPS } from "@/lib/config";
import { bulbulSpeaks, languageName } from "@/lib/languages";
import { PHRASE_GROUPS, type Phrase } from "@/lib/talk/phrasebook";
import type { TurnEvent } from "@/lib/talk/turns";
import { Icon } from "../icons";
import { StepNav } from "../shell";
import { TurnCard } from "../turn-card";
import { Button, Card, InLanguage, LinkButton, Notice, Working } from "../ui";
import { callApi, errorText, fetchAudio, uploadClips } from "../api";
import { RecordButton, RecordModeSwitch } from "./record-button";
import { usePlayback } from "../use-playback";
import { openMicrophone } from "./use-recorder";

interface TalkScreenProps {
  visitId: string;
  doctor: DoctorRow;
  patient: PatientRow;
  initialTurns: TurnRow[];
  hasConsent: boolean;
  consentText: string | null;
  phrases: readonly Phrase[];
  phrasesReviewed: boolean;
}

const STAGES = { transcribing: "Writing down the words…", translating: "Translating…", checking: "Checking the translation…" };

export function TalkScreen({ visitId, doctor, patient, initialTurns, hasConsent, consentText, phrases, phrasesReviewed }: TalkScreenProps) {
  const base = `/api/clinic/visits/${visitId}`;
  const [turns, setTurns] = useState(initialTurns);
  const [consented, setConsented] = useState(hasConsent);
  const [stage, setStage] = useState<keyof typeof STAGES | "uploading" | null>(null);
  const [problem, setProblem] = useState("");
  const [mode, setMode] = useState<"hold" | "tap">("hold");
  const [loadingAudio, setLoadingAudio] = useState<string | null>(null);
  const [consentBusy, setConsentBusy] = useState(false);
  const sounds = useRef(new Map<string, string>());
  const listEnd = useRef<HTMLDivElement>(null);
  const { playing, play, stop } = usePlayback();
  const busy = stage !== null || loadingAudio !== null;

  const canPlay = (turn: TurnRow) =>
    turn.speaker === "doctor" && turn.status === "passed" && turn.translated_text !== null && bulbulSpeaks(turn.target_language);

  const showTurn = useCallback((turn: TurnRow) => {
    setTurns((known) => (known.some(({ id }) => id === turn.id) ? known.map((old) => (old.id === turn.id ? turn : old)) : [...known, turn]));
    requestAnimationFrame(() => listEnd.current?.scrollIntoView({ block: "nearest" }));
  }, []);

  async function playTurn(turn: TurnRow) {
    if (playing === turn.id) return stop();
    setProblem("");
    try {
      let sound = sounds.current.get(turn.id);
      if (!sound) {
        setLoadingAudio(turn.id);
        sound = URL.createObjectURL(await fetchAudio("POST", `${base}/turns/${turn.id}/audio`));
        sounds.current.set(turn.id, sound);
        setLoadingAudio(null);
      }
      await play(turn.id, sound);
    } catch (error) {
      setLoadingAudio(null);
      const blocked = error instanceof DOMException && error.name === "NotAllowedError";
      setProblem(blocked ? "The browser held the sound back. Press Play to patient." : errorText(error));
    }
  }

  async function sendClips(speaker: TurnRow["speaker"], clips: Blob[]) {
    setProblem("");
    setStage("uploading");
    let last: TurnRow | null = null;
    try {
      await uploadClips<TurnEvent>(`${base}/turns`, clips, { speaker }, (event) => {
        if (event.type === "stage") setStage(event.stage);
        if (event.type === "turn") {
          last = event.turn;
          showTurn(event.turn);
        }
      });
      setStage(null);
      if (last && canPlay(last)) await playTurn(last);
    } catch (error) {
      setStage(null);
      setProblem(errorText(error));
    }
  }

  async function askPhrase(phraseId: string) {
    setProblem("");
    try {
      const { turn } = await callApi<{ turn: TurnRow }>("POST", `${base}/phrases`, { phraseId });
      showTurn(turn);
      if (canPlay(turn)) await playTurn(turn);
    } catch (error) {
      setProblem(errorText(error));
    }
  }

  async function agree() {
    setConsentBusy(true);
    setProblem("");
    try {
      const stream = await openMicrophone();
      stream.getTracks().forEach((track) => track.stop());
      await callApi("POST", `${base}/consent`);
      setConsented(true);
    } catch (error) {
      setProblem(errorText(error));
    }
    setConsentBusy(false);
  }

  const groups = Object.entries(PHRASE_GROUPS) as [keyof typeof PHRASE_GROUPS, string][];

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <StepNav current="Talk" links={{ Prescribe: `/clinic/${visitId}/prescribe` }} />
        <LinkButton href={`/clinic/${visitId}/prescribe`} variant="secondary" icon="arrow">
          Go to prescription
        </LinkButton>
      </div>
      <div>
        <h1 className="text-title font-bold">Talk with {patient.name}</h1>
        <p className="text-muted">
          Doctor speaks {languageName(doctor.language)}. Patient speaks {languageName(patient.language)}.
        </p>
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_360px] lg:gap-8">
        <div className="flex min-w-0 flex-col gap-4">
          {turns.length === 0 && consented && !stage && (
            <p className="rounded-card border border-line p-6 text-muted">
              The conversation will appear here. Press a button below and speak, or pick a question from the phrasebook.
            </p>
          )}
          {turns.length > 0 && (
            <div className="flex flex-col gap-4" aria-live="polite" aria-label="Conversation">
              {turns.map((turn) => (
                <TurnCard
                  key={turn.id}
                  turn={turn}
                  checking={stage === "checking"}
                  playing={playing === turn.id}
                  loading={loadingAudio === turn.id}
                  onPlay={canPlay(turn) ? () => void playTurn(turn) : undefined}
                />
              ))}
            </div>
          )}
          <div ref={listEnd} className="scroll-mb-64" />

          <div className="sticky bottom-0 -mx-4 flex flex-col gap-2 border-t border-line bg-surface px-4 py-4 sm:mx-0 sm:px-0">
            {stage && stage !== "checking" && <Working>{stage === "uploading" ? "Sending the recording…" : STAGES[stage]}</Working>}
            {problem && (
              <Notice tone="error" title="That did not work" live>
                {problem}
              </Notice>
            )}
            {consented ? (
              <>
                <div className="grid grid-cols-2 gap-4">
                  {(["doctor", "patient"] as const).map((speaker) => (
                    <RecordButton
                      key={speaker}
                      label={speaker === "doctor" ? "Doctor" : "Patient"}
                      detail={`${mode === "hold" ? "Hold" : "Tap"} to speak ${languageName(speaker === "doctor" ? doctor.language : patient.language)}`}
                      mode={mode}
                      maxClips={MAX_TALK_CLIPS}
                      disabled={busy}
                      onClips={(clips) => void sendClips(speaker, clips)}
                      onProblem={setProblem}
                    />
                  ))}
                </div>
                <RecordModeSwitch mode={mode} onChange={setMode} />
              </>
            ) : (
              <Card aria-labelledby="consent-heading" className="flex flex-col gap-4">
                <h2 id="consent-heading" className="text-card font-semibold">
                  Ask before recording
                </h2>
                <p>
                  Speech is recorded only while a button is on. The audio is used once and never stored. The written
                  conversation stays in this visit until you delete it.
                </p>
                {consentText && (
                  <div className="rounded-button bg-panel p-4">
                    <p className="text-label font-medium text-muted">Show this to the patient</p>
                    <InLanguage as="p" code={patient.language} className="text-lead font-semibold">
                      {consentText}
                    </InLanguage>
                  </div>
                )}
                <Button size="large" busy={consentBusy} onClick={agree} icon="check">
                  The patient agrees
                </Button>
              </Card>
            )}
          </div>
        </div>

        {phrases.length > 0 && (
          <section aria-labelledby="phrasebook-heading" className="flex flex-col gap-2">
            <h2 id="phrasebook-heading" className="text-section font-semibold">
              Phrasebook
            </h2>
            <p className="text-small text-muted">
              Tap a question to {bulbulSpeaks(patient.language) ? "play" : "show"} it in {languageName(patient.language)}.
              {phrasesReviewed ? "" : " Draft wording, not yet checked by a fluent speaker."}
            </p>
            <div className="rounded-card border border-line">
              {groups.map(([group, name], index) => (
                <details key={group} name="phrasebook" open={index === 0} className="group border-line not-first:border-t">
                  <summary className="flex min-h-12 items-center justify-between gap-2 px-4 font-semibold">
                    {name}
                    <Icon name="chevron" className="size-5 text-muted group-open:rotate-180" />
                  </summary>
                  <ul className="flex flex-col gap-2 px-4 pb-4">
                    {phrases
                      .filter((phrase) => phrase.group === group)
                      .map((phrase) => (
                        <li key={phrase.id}>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void askPhrase(phrase.id)}
                            className="flex min-h-12 w-full items-center rounded-button border border-muted px-4 py-2 text-left hover:bg-panel disabled:cursor-not-allowed disabled:border-line disabled:text-muted"
                          >
                            <InLanguage code={doctor.language}>{phrase.text}</InLanguage>
                          </button>
                        </li>
                      ))}
                  </ul>
                </details>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
