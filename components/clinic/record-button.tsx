"use client";

import { Icon, Spinner } from "../icons";
import { useRecorder } from "./use-recorder";

interface RecordButtonProps {
  label: string;
  detail: string;
  mode: "hold" | "tap";
  maxClips: number;
  disabled: boolean;
  onClips: (clips: Blob[]) => void;
  onProblem: (message: string) => void;
}

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

export function RecordButton({ label, detail, mode, maxClips, disabled, onClips, onProblem }: RecordButtonProps) {
  const { state, seconds, start, stop } = useRecorder({ maxClips, onFinish: onClips, onProblem });
  const recording = state === "recording";
  const isTalkKey = (key: string) => key === " " || key === "Enter";

  const holdHandlers = {
    onPointerDown: (event: React.PointerEvent<HTMLButtonElement>) => {
      if (event.button !== 0) return;
      event.currentTarget.setPointerCapture(event.pointerId);
      void start();
    },
    onPointerUp: () => void stop(),
    onPointerCancel: () => void stop(),
    onContextMenu: (event: React.MouseEvent) => event.preventDefault(),
    onKeyDown: (event: React.KeyboardEvent) => {
      if (!isTalkKey(event.key)) return;
      event.preventDefault();
      if (!event.repeat) void start();
    },
    onKeyUp: (event: React.KeyboardEvent) => {
      if (!isTalkKey(event.key)) return;
      event.preventDefault();
      void stop();
    },
    onBlur: () => void stop(),
  };
  const tapHandlers = { onClick: () => void (state === "idle" ? start() : stop()) };

  const prompt = recording
    ? `${clock(seconds)} · ${mode === "hold" ? "Release to send" : "Tap to send"}`
    : state === "starting"
      ? "Starting…"
      : detail;

  return (
    <button
      type="button"
      {...(mode === "hold" ? holdHandlers : tapHandlers)}
      disabled={disabled && state === "idle"}
      aria-pressed={recording}
      className={`flex min-h-24 w-full touch-none select-none flex-col items-center justify-center gap-1 rounded-card border-2 px-2 py-4 text-center transition-colors [-webkit-touch-callout:none] disabled:cursor-not-allowed disabled:border-line disabled:bg-line disabled:text-muted ${
        recording ? "border-error bg-surface text-ink" : "border-primary bg-primary text-surface hover:bg-primary-hover"
      }`}
    >
      <span className="flex items-center gap-2 text-card font-semibold">
        {state === "starting" ? (
          <Spinner />
        ) : (
          <Icon name={recording ? "stop" : "mic"} className={`size-6 ${recording ? "text-error" : ""}`} />
        )}
        {recording ? "Recording" : label}
      </span>
      <span className="text-small">{prompt}</span>
    </button>
  );
}

export function RecordModeSwitch({ mode, onChange }: { mode: "hold" | "tap"; onChange: (mode: "hold" | "tap") => void }) {
  return (
    <label className="flex min-h-11 items-center gap-2 text-small text-muted">
      <input
        type="checkbox"
        className="size-5 accent-primary"
        checked={mode === "tap"}
        onChange={(event) => onChange(event.target.checked ? "tap" : "hold")}
      />
      Tap to start and stop, instead of holding
    </label>
  );
}
