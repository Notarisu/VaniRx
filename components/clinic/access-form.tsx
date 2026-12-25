"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Button, Field, inputClass, Notice } from "../ui";
import { callApi, errorText } from "../api";

export function AccessForm() {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setProblem("");
    try {
      await callApi("POST", "/api/session", { code });
      router.refresh();
    } catch (error) {
      setProblem(errorText(error));
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <Field label="Access code" hint="Ask the clinic owner for the code.">
        {(props) => (
          <input
            {...props}
            type="password"
            autoComplete="current-password"
            required
            className={inputClass}
            value={code}
            onChange={(event) => setCode(event.target.value)}
          />
        )}
      </Field>
      {problem && (
        <Notice tone="error" title="Not opened" live>
          {problem}
        </Notice>
      )}
      <Button type="submit" busy={busy} disabled={!code.trim()}>
        Open clinic
      </Button>
    </form>
  );
}
