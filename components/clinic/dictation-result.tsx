import type { DictationRecord } from "@/lib/db/records";
import type { LanguageCode } from "@/lib/languages";
import { InLanguage, Notice } from "../ui";

export function DictationResult({ dictation, language }: { dictation: DictationRecord; language: LanguageCode }) {
  const { transcript, text, corrections, degraded } = dictation;
  return (
    <div className="flex flex-col gap-4">
      {degraded && (
        <Notice tone="warning" title="The dictation was not cleaned up">
          Sarvam could only return the raw words. Check every detail carefully.
        </Notice>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <p className="text-label font-medium text-muted">What was heard</p>
          <InLanguage as="p" code={language} className="break-words">
            {transcript}
          </InLanguage>
        </div>
        <div>
          <p className="text-label font-medium text-muted">What was written</p>
          <InLanguage as="p" code={language} className="break-words">
            {text}
          </InLanguage>
        </div>
      </div>
      <div>
        <p className="text-label font-medium text-muted">Names changed by Dictate</p>
        {corrections.length === 0 ? (
          <p>None</p>
        ) : (
          <ul>
            {corrections.map(({ heard, wrote }, index) => (
              <li key={index}>
                Heard <span className="font-semibold">{heard}</span>, wrote <span className="font-semibold">{wrote}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
