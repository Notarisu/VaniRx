"use client";

import { useRef, useState } from "react";
import { Button, Notice } from "../ui";
import { callApi, errorText } from "../api";

export function DeleteVisit({ visitId, patientName, onDeleted }: { visitId: string; patientName: string; onDeleted: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");

  async function remove() {
    setBusy(true);
    setProblem("");
    try {
      await callApi("DELETE", `/api/clinic/visits/${visitId}`);
      dialog.current?.close();
      onDeleted();
    } catch (error) {
      setProblem(errorText(error));
    }
    setBusy(false);
  }

  return (
    <>
      <Button variant="quiet" icon="trash" onClick={() => dialog.current?.showModal()} aria-label={`Delete the visit of ${patientName}`}>
        Delete visit
      </Button>
      <dialog
        ref={dialog}
        aria-labelledby={`delete-${visitId}`}
        className="m-auto w-[calc(100%-32px)] max-w-md rounded-card border border-line bg-surface p-6 text-ink backdrop:bg-ink/50"
      >
        <div className="flex flex-col gap-4">
          <h2 id={`delete-${visitId}`} className="text-card font-semibold">
            Delete the visit of {patientName}?
          </h2>
          <p>The conversation, prescription, audio and patient link are removed for good. This cannot be undone.</p>
          {problem && (
            <Notice tone="error" title="Not deleted" live>
              {problem}
            </Notice>
          )}
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="secondary" onClick={() => dialog.current?.close()}>
              Keep visit
            </Button>
            <Button icon="trash" busy={busy} onClick={remove}>
              Delete visit
            </Button>
          </div>
        </div>
      </dialog>
    </>
  );
}
