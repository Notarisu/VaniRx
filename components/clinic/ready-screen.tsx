"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { PATIENT_LINK_DAYS } from "@/lib/config";
import type { ClipOutcome } from "@/lib/prescriptions";
import { callApi, errorText } from "../api";
import { Icon } from "../icons";
import { StepNav } from "../shell";
import { Button, Card, LinkButton, Notice, StatusLabel, Working } from "../ui";
import { DeleteVisit } from "./delete-visit";
import { forgetLink, recallLink, rememberLink } from "./patient-link";
import { QrCode } from "./qr-code";

const noSubscription = () => () => undefined;

interface ReadyScreenProps {
  visitId: string;
  patientName: string;
  languageName: string;
  version: number;
}

export function ReadyScreen({ visitId, patientName, languageName, version }: ReadyScreenProps) {
  const router = useRouter();
  const base = `/api/clinic/visits/${visitId}`;
  const remembered = useSyncExternalStore(noSubscription, () => recallLink(visitId), () => undefined);
  const [created, setCreated] = useState<string | null>(null);
  const token = created ?? remembered;
  const [clips, setClips] = useState<ClipOutcome[] | null>(null);
  const [audioProblem, setAudioProblem] = useState("");
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState<"link" | "revise" | null>(null);
  const [copied, setCopied] = useState(false);

  const requestAudio = useCallback(
    () =>
      callApi<{ clips: ClipOutcome[] }>("POST", `${base}/audio`).then(
        (result) => setClips(result.clips),
        (error: unknown) => setAudioProblem(errorText(error)),
      ),
    [base],
  );

  useEffect(() => {
    void requestAudio();
  }, [requestAudio]);

  function retryAudio() {
    setClips(null);
    setAudioProblem("");
    void requestAudio();
  }

  async function newLink() {
    setBusy("link");
    setProblem("");
    try {
      const { token: fresh } = await callApi<{ token: string }>("POST", `${base}/link`);
      rememberLink(visitId, fresh);
      setCreated(fresh);
    } catch (error) {
      setProblem(errorText(error));
    }
    setBusy(null);
  }

  async function revise() {
    setBusy("revise");
    setProblem("");
    try {
      await callApi("POST", `${base}/revision`);
      router.push(`/clinic/${visitId}/prescribe`);
    } catch (error) {
      setProblem(errorText(error));
      setBusy(null);
    }
  }

  const url = token ? `${window.location.origin}/p/${token}` : null;
  const failed = clips?.filter((clip) => clip.state === "failed") ?? [];

  return (
    <div className="flex flex-col gap-6">
      <StepNav current="Explain" links={{ Talk: `/clinic/${visitId}` }} />
      <div className="flex items-start gap-4">
        <span className="flex size-12 shrink-0 items-center justify-center rounded-full border-2 border-success">
          <Icon name="check" className="size-6 text-success" />
        </span>
        <div>
          <h1 className="text-title font-bold">Approved and ready</h1>
          <p className="text-muted">
            {patientName} can now read and hear the prescription in {languageName}.{version > 1 ? ` This is version ${version}.` : ""}
          </p>
        </div>
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_360px] lg:gap-8">
        <Card aria-labelledby="qr-heading" className="flex flex-col items-center gap-4 text-center">
          <h2 id="qr-heading" className="text-section font-semibold">
            Ask {patientName} to scan this
          </h2>
          {token === undefined ? (
            <Working>Loading the code…</Working>
          ) : url ? (
            <>
              <QrCode value={url} label={`QR code that opens the prescription for ${patientName}`} />
              <p className="text-small text-muted">Works for {PATIENT_LINK_DAYS} days. Anyone with the link can open it.</p>
              <div className="flex flex-wrap justify-center gap-2">
                <LinkButton href={`/p/${token}`} target="_blank" prefetch={false} icon="arrow">
                  Open patient page
                </LinkButton>
                <Button
                  variant="secondary"
                  icon={copied ? "check" : "copy"}
                  onClick={() =>
                    navigator.clipboard.writeText(url).then(
                      () => setCopied(true),
                      () => setProblem("The link could not be copied. Open the patient page and copy its address."),
                    )
                  }
                >
                  {copied ? "Link copied" : "Copy link"}
                </Button>
                <LinkButton href={`/p/${token}/print`} target="_blank" prefetch={false} variant="secondary" icon="print">
                  Print
                </LinkButton>
              </div>
            </>
          ) : (
            <>
              <p className="max-w-md">
                For safety, the code is shown only in the browser tab that approved the prescription. The patient&apos;s earlier
                link still works. Making a new code stops the earlier link.
              </p>
              <Button busy={busy === "link"} onClick={newLink}>
                Make a new QR code
              </Button>
            </>
          )}
          {problem && (
            <Notice tone="error" title="That did not work" live>
              {problem}
            </Notice>
          )}
        </Card>

        <div className="flex flex-col gap-6">
          <Card aria-labelledby="audio-heading" className="flex flex-col gap-4">
            <h2 id="audio-heading" className="text-card font-semibold">
              Audio
            </h2>
            {!clips && !audioProblem && <Working>Making the audio…</Working>}
            {audioProblem && (
              <Notice tone="error" title="The audio was not made" live>
                {audioProblem} The patient can still read everything.
              </Notice>
            )}
            {clips && (
              <ul className="flex flex-col gap-2">
                {clips.map((clip) => (
                  <li key={clip.id} className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold">{clip.label}</span>
                    {clip.state === "ready" && <StatusLabel tone="success">Ready</StatusLabel>}
                    {clip.state === "none" && <StatusLabel tone="warning">Text only</StatusLabel>}
                    {clip.state === "failed" && <StatusLabel tone="error">Failed</StatusLabel>}
                  </li>
                ))}
              </ul>
            )}
            {failed.length > 0 && <p className="text-small">{failed[0]?.problem} The patient can still read everything.</p>}
            {(failed.length > 0 || audioProblem) && (
              <Button variant="secondary" onClick={retryAudio} className="self-start">
                Try the audio again
              </Button>
            )}
          </Card>
          <div className="flex flex-col items-start gap-2">
            <Button variant="secondary" icon="edit" busy={busy === "revise"} onClick={revise}>
              Change prescription
            </Button>
            <LinkButton href="/clinic" variant="secondary" icon="plus">
              New visit
            </LinkButton>
            <DeleteVisit
              visitId={visitId}
              patientName={patientName}
              onDeleted={() => {
                forgetLink(visitId);
                router.push("/clinic");
              }}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
