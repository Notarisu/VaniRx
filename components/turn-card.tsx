import type { TurnRow } from "@/lib/db/records";
import { languageName } from "@/lib/languages";
import { Button, InLanguage, Notice, StatusLabel, Working } from "./ui";

export type ShownTurn = Pick<
  TurnRow,
  "speaker" | "phrase_id" | "source_language" | "target_language" | "source_text" | "translated_text" | "back_translation" | "status" | "flags"
>;

interface TurnCardProps {
  turn: ShownTurn;
  checking?: boolean;
  playing?: boolean;
  loading?: boolean;
  onPlay?: () => void;
}

/** The original always sits beside the translation, so either person can spot a mistake. */
export function TurnCard({ turn, checking = false, playing = false, loading = false, onPlay }: TurnCardProps) {
  const { speaker, source_language: from, target_language: to, translated_text: translation, status } = turn;
  const fromDoctor = speaker === "doctor";
  return (
    <article className={`flex flex-col gap-2 rounded-card border border-line p-4 ${fromDoctor ? "bg-panel" : "bg-surface"}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-small font-semibold">{fromDoctor ? "Doctor" : "Patient"}</h3>
        {status === "passed" && translation && (
          <StatusLabel tone="success">{turn.phrase_id ? "Phrasebook" : "Translation checked"}</StatusLabel>
        )}
      </div>
      <div className={`grid gap-4 ${translation ? "sm:grid-cols-2" : ""}`}>
        <div>
          <p className="text-label font-medium text-muted">{languageName(from)}, as spoken</p>
          <InLanguage as="p" code={from} className="break-words">
            {turn.source_text}
          </InLanguage>
        </div>
        {translation && (
          <div>
            <p className="text-label font-medium text-muted">{languageName(to)}</p>
            <InLanguage as="p" code={to} className="break-words font-semibold">
              {translation}
            </InLanguage>
          </div>
        )}
      </div>
      {status === "checking" &&
        (checking ? (
          <Working>Checking the translation…</Working>
        ) : (
          <Notice tone="warning" title="Not checked">
            The check did not finish. {fromDoctor ? "Say it again." : "Ask the patient to say it again."}
          </Notice>
        ))}
      {status === "flagged" && (
        <Notice
          tone={fromDoctor ? "error" : "warning"}
          title={fromDoctor ? "Not played to the patient. Please rephrase." : "Check this with the patient"}
        >
          <ul className="list-disc pl-4">
            {turn.flags.map((flag) => (
              <li key={flag.code}>{flag.message}</li>
            ))}
          </ul>
          {turn.back_translation && (
            <p className="mt-1 text-small">
              Translated back, it says: <InLanguage code={from}>{turn.back_translation}</InLanguage>
            </p>
          )}
        </Notice>
      )}
      {onPlay && (
        <Button variant="secondary" icon={playing ? "stop" : "play"} busy={loading} onClick={onPlay} className="self-start">
          {playing ? "Stop" : "Play to patient"}
        </Button>
      )}
    </article>
  );
}
