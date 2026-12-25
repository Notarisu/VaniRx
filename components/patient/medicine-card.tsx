import type { Explanation } from "@/lib/explain";
import type { LanguageCode } from "@/lib/languages";
import { chosenTimes, type RxFields } from "@/lib/rx/types";
import type { PatientText } from "@/lib/templates/types";
import { Icon } from "../icons";
import { Button, InLanguage, Notice } from "../ui";

export interface CardPlayback {
  state: "idle" | "loading" | "playing";
  onPress: () => void;
}

export type ScreenText = Omit<PatientText, "forPatient">;

interface MedicineCardProps {
  fields: RxFields;
  explanation: Explanation;
  language: LanguageCode;
  contentLanguage?: LanguageCode;
  text: ScreenText;
  playback: CardPlayback | null;
}

export function MedicineCard({ fields, explanation, language, contentLanguage = language, text, playback }: MedicineCardProps) {
  const playing = playback?.state === "playing";
  return (
    <article className={`flex flex-col gap-4 rounded-card border-2 bg-surface p-4 text-lead sm:p-6 ${playing ? "border-primary" : "border-line"}`}>
      <h2 className="break-words text-section font-semibold">
        {fields.medicine_generic}
        <span className="block text-lead font-normal text-muted">
          {[fields.brand, fields.strength, fields.form].filter(Boolean).join(" · ")}
        </span>
      </h2>
      {explanation.kind !== "original" && chosenTimes(fields.schedule).length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {chosenTimes(fields.schedule).map((time) => (
            <li key={time} className="flex min-h-12 items-center gap-2 rounded-button bg-panel px-4 font-semibold">
              <Icon name={time} className="size-7 text-primary" />
              <InLanguage code={language}>{text.times[time]}</InLanguage>
            </li>
          ))}
        </ul>
      )}
      {explanation.kind === "original" ? (
        <>
          <p className="break-words">{explanation.text}</p>
          <Notice tone="warning" title="Please ask your doctor or pharmacist">
            {language !== "en-IN" && <InLanguage code={language}>{text.askDoctor}</InLanguage>}
          </Notice>
        </>
      ) : (
        <InLanguage as="p" code={contentLanguage} className="break-words">
          {explanation.text}
        </InLanguage>
      )}
      {playback && (
        <Button size="large" variant="secondary" icon={playing ? "stop" : "play"} busy={playback.state === "loading"} onClick={playback.onPress} className="self-start">
          <InLanguage code={language}>{playing ? text.stop : text.listen}</InLanguage>
          <span className="sr-only">: {fields.medicine_generic}</span>
        </Button>
      )}
    </article>
  );
}
