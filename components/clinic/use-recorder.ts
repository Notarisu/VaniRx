"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { SPLIT_AFTER_SECONDS, SPLIT_LATEST_SECONDS } from "@/lib/config";

const TICK_MS = 100;
const QUIET_LEVEL = 0.015;
const QUIET_TICKS = 3;
const SHORTEST_SECONDS = 0.4;

export type RecorderState = "idle" | "starting" | "recording";

interface Session {
  stream: MediaStream;
  recorder: MediaRecorder;
  clips: Promise<Blob>[];
  level: (() => number) | null;
  context: AudioContext | null;
  timer: ReturnType<typeof setInterval>;
}

function supportedType(): string | undefined {
  return ["audio/webm;codecs=opus", "audio/mp4", "audio/webm"].find((type) => MediaRecorder.isTypeSupported(type));
}

function microphoneProblem(error: unknown): string {
  const name = error instanceof DOMException ? error.name : "";
  if (name === "NotAllowedError") {
    return "The microphone is blocked. Allow it in the browser's site settings, then try again.";
  }
  if (name === "NotFoundError") return "No microphone was found. Connect one, then try again.";
  return "The microphone could not start. Close other apps that use it, then try again.";
}

export async function openMicrophone(): Promise<MediaStream> {
  if (typeof MediaRecorder === "undefined" || !navigator.mediaDevices?.getUserMedia) {
    throw new Error("This browser cannot record here. Open the app over https in Chrome or Safari.");
  }
  try {
    return await navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true },
    });
  } catch (error) {
    throw new Error(microphoneProblem(error));
  }
}

function levelMeter(stream: MediaStream): Pick<Session, "level" | "context"> {
  try {
    const context = new AudioContext();
    const analyser = context.createAnalyser();
    analyser.fftSize = 1024;
    context.createMediaStreamSource(stream).connect(analyser);
    const samples = new Float32Array(analyser.fftSize);
    const level = () => {
      analyser.getFloatTimeDomainData(samples);
      return Math.sqrt(samples.reduce((sum, sample) => sum + sample * sample, 0) / samples.length);
    };
    return { level, context };
  } catch {
    // Without a meter, long recordings are split by time alone.
    return { level: null, context: null };
  }
}

function startClip(stream: MediaStream): { recorder: MediaRecorder; clip: Promise<Blob> } {
  const mimeType = supportedType();
  const recorder = new MediaRecorder(stream, { ...(mimeType ? { mimeType } : {}), audioBitsPerSecond: 64_000 });
  const parts: Blob[] = [];
  const clip = new Promise<Blob>((resolve) => {
    recorder.ondataavailable = (event) => parts.push(event.data);
    recorder.onstop = () => resolve(new Blob(parts, { type: recorder.mimeType || mimeType || "audio/webm" }));
  });
  recorder.start();
  return { recorder, clip };
}

/** Records in memory only. Long speech is cut at a pause, because Sarvam accepts 30 seconds at a time. */
export function useRecorder({
  maxClips,
  onFinish,
  onProblem,
}: {
  maxClips: number;
  onFinish: (clips: Blob[]) => void;
  onProblem: (message: string) => void;
}) {
  const [state, setState] = useState<RecorderState>("idle");
  const [seconds, setSeconds] = useState(0);
  const session = useRef<Session | null>(null);
  const released = useRef(false);
  const busy = useRef(false);
  const startedAt = useRef(0);

  const close = useCallback((current: Session) => {
    clearInterval(current.timer);
    current.stream.getTracks().forEach((track) => track.stop());
    void current.context?.close();
    session.current = null;
    busy.current = false;
  }, []);

  const stop = useCallback(async () => {
    released.current = true;
    const current = session.current;
    if (!current) return;
    session.current = null;
    clearInterval(current.timer);
    if (current.recorder.state !== "inactive") current.recorder.stop();
    const clips = await Promise.all(current.clips);
    const length = (Date.now() - startedAt.current) / 1000;
    close(current);
    setState("idle");
    if (length < SHORTEST_SECONDS) onProblem("That was too short. Keep recording while you speak.");
    else onFinish(clips.filter((clip) => clip.size > 0));
  }, [close, onFinish, onProblem]);

  const start = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    released.current = false;
    setSeconds(0);
    setState("starting");
    let stream: MediaStream;
    try {
      stream = await openMicrophone();
    } catch (error) {
      busy.current = false;
      setState("idle");
      onProblem(error instanceof Error ? error.message : "The microphone could not start.");
      return;
    }
    if (released.current) {
      stream.getTracks().forEach((track) => track.stop());
      busy.current = false;
      setState("idle");
      onProblem("Keep holding the button until you finish speaking.");
      return;
    }

    const first = startClip(stream);
    let clipStarted = Date.now();
    let quietTicks = 0;
    startedAt.current = clipStarted;
    const current: Session = {
      stream,
      recorder: first.recorder,
      clips: [first.clip],
      ...levelMeter(stream),
      timer: setInterval(() => {
        setSeconds(Math.floor((Date.now() - startedAt.current) / 1000));
        const length = (Date.now() - clipStarted) / 1000;
        quietTicks = current.level && current.level() < QUIET_LEVEL ? quietTicks + 1 : 0;
        const atPause = length >= SPLIT_AFTER_SECONDS && quietTicks >= QUIET_TICKS;
        if (!atPause && length < SPLIT_LATEST_SECONDS) return;
        if (current.clips.length >= maxClips) {
          void stop();
          return;
        }
        current.recorder.stop();
        const next = startClip(stream);
        current.recorder = next.recorder;
        current.clips.push(next.clip);
        clipStarted = Date.now();
        quietTicks = 0;
      }, TICK_MS),
    };
    session.current = current;
    setState("recording");
  }, [maxClips, onProblem, stop]);

  useEffect(
    () => () => {
      released.current = true;
      if (session.current) close(session.current);
    },
    [close],
  );

  return { state, seconds, start, stop };
}
