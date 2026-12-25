"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { LanguageCode } from "@/lib/languages";
import type { PatientLine } from "@/lib/patient-view";
import { fetchAudio } from "../api";
import { Button, InLanguage, LinkButton, Notice, StatusLabel } from "../ui";
import { usePlayback } from "../use-playback";
import { MedicineCard, type ScreenText } from "./medicine-card";

interface PatientScreenProps {
  token: string;
  heading: string;
  /** The language of buttons and headings. English when the patient's language has no template file. */
  language: LanguageCode;
  contentLanguage: LanguageCode;
  text: ScreenText;
  reviewed: boolean;
  lines: PatientLine[];
  advice: { text: string; hasAudio: boolean; language: LanguageCode } | null;
}

export function PatientScreen({ token, heading, language, contentLanguage, text, reviewed, lines, advice }: PatientScreenProps) {
  const { playing, play, stop } = usePlayback();
  const [loading, setLoading] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [playingAll, setPlayingAll] = useState(false);
  const stopped = useRef(false);
  const sounds = useRef(new Map<string, Promise<string>>());

  /** Clips are fetched early, because phones only allow sound that starts right after a tap. */
  const load = useCallback(
    (id: string): Promise<string> => {
      const known = sounds.current.get(id);
      if (known) return known;
      const sound = fetchAudio("GET", `/api/p/${token}/audio/${id}`).then((clip) => URL.createObjectURL(clip));
      sound.catch(() => sounds.current.delete(id));
      sounds.current.set(id, sound);
      return sound;
    },
    [token],
  );

  const tracks = [
    ...lines.flatMap(({ id, explanation }) => (explanation.kind === "original" ? [] : [{ id, files: explanation.kind === "recorded" ? explanation.files : null }])),
    ...(advice?.hasAudio ? [{ id: "advice", files: null }] : []),
  ];

  useEffect(() => {
    for (const { id, explanation } of lines) if (explanation.kind === "synthetic") load(id).catch(() => undefined);
    if (advice?.hasAudio) load("advice").catch(() => undefined);
  }, [lines, advice, load]);

  async function playTrack({ id, files }: (typeof tracks)[number]): Promise<boolean> {
    if (files) {
      for (const file of files) if (!(await play(id, file))) return false;
      return true;
    }
    setLoading(id);
    const source = await load(id).finally(() => setLoading(null));
    return stopped.current ? false : play(id, source);
  }

  async function run(chosen: typeof tracks, all: boolean) {
    stop();
    stopped.current = false;
    setFailed(false);
    setPlayingAll(all);
    try {
      for (const track of chosen) if (!(await playTrack(track))) break;
    } catch {
      setFailed(true);
    }
    setPlayingAll(false);
  }

  function halt() {
    stopped.current = true;
    stop();
  }

  const stateOf = (id: string) => (playing === id ? "playing" : loading === id ? "loading" : "idle");

  function toggle(id: string) {
    if (playing === id) halt();
    else void run(tracks.filter((track) => track.id === id), false);
  }

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-6 text-lead">
      <div className="flex flex-col gap-2">
        <InLanguage as="h1" code={language} className="text-title font-bold">
          {text.title}
        </InLanguage>
        <InLanguage as="p" code={language}>
          {heading}
        </InLanguage>
        {!reviewed && (
          <StatusLabel tone="warning" size="text-lead">
            Draft wording{language !== "en-IN" && <InLanguage code={language}> · {text.draftWording}</InLanguage>}
          </StatusLabel>
        )}
      </div>

      {tracks.length > 0 && (
        <Button size="large" icon={playingAll ? "stop" : "play"} onClick={() => (playingAll ? halt() : void run(tracks, true))} className="min-h-16 w-full">
          <span>
            <InLanguage code={language}>{playingAll ? text.stop : text.playAll}</InLanguage>
            {language !== "en-IN" && <span className="whitespace-nowrap font-normal"> ({playingAll ? "Stop" : "Play all"})</span>}
          </span>
        </Button>
      )}
      <div aria-live="polite">
        {failed && (
          <Notice tone="error" title="The audio did not play. Please try again.">
            {language !== "en-IN" && <InLanguage code={language}>{text.audioFailed}</InLanguage>}
          </Notice>
        )}
      </div>

      {lines.map(({ id, fields, explanation }) => (
        <MedicineCard key={id} fields={fields} explanation={explanation} language={language} contentLanguage={contentLanguage} text={text} playback={explanation.kind === "original" ? null : { state: stateOf(id), onPress: () => toggle(id) }} />
      ))}

      {advice && (
        <section className={`flex flex-col gap-4 rounded-card border-2 p-4 sm:p-6 ${playing === "advice" ? "border-primary" : "border-line"}`}>
          <InLanguage as="h2" code={language} className="text-section font-semibold">
            {text.advice}
          </InLanguage>
          <InLanguage as="p" code={advice.language} className="break-words">
            {advice.text}
          </InLanguage>
          {advice.hasAudio && (
            <Button
              size="large"
              variant="secondary"
              icon={stateOf("advice") === "playing" ? "stop" : "play"}
              busy={stateOf("advice") === "loading"}
              onClick={() => toggle("advice")}
              className="self-start"
            >
              <InLanguage code={language}>{stateOf("advice") === "playing" ? text.stop : text.listen}</InLanguage>
            </Button>
          )}
        </section>
      )}

      <LinkButton href={`/p/${token}/print`} prefetch={false} size="large" variant="secondary" icon="print" className="self-start">
        <InLanguage code={language}>{text.print}</InLanguage>
        {language !== "en-IN" && <span className="font-normal">(Print)</span>}
      </LinkButton>
      <InLanguage as="p" code={language} className="font-semibold">
        {text.notice}
      </InLanguage>
    </div>
  );
}
