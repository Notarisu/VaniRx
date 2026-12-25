import Link from "next/link";
import { useId, type ComponentProps, type ReactNode } from "react";
import { LANGUAGES, type LanguageCode } from "@/lib/languages";
import { Icon, Spinner, type IconName } from "./icons";

const VARIANTS = {
  primary: "bg-primary text-surface hover:bg-primary-hover border-primary hover:border-primary-hover",
  secondary: "bg-surface text-primary border-muted hover:bg-panel",
  quiet: "bg-transparent text-primary border-transparent hover:bg-panel",
};
const SIZES = { normal: "min-h-11 px-4 py-2 text-body", large: "min-h-14 px-6 py-3 text-lead" };

interface ButtonStyle {
  variant?: keyof typeof VARIANTS;
  size?: keyof typeof SIZES;
}

const buttonClass = ({ variant = "primary", size = "normal" }: ButtonStyle, extra = "") =>
  `inline-flex items-center justify-center gap-2 rounded-button border font-semibold transition-colors disabled:cursor-not-allowed disabled:border-line disabled:bg-line disabled:text-muted ${VARIANTS[variant]} ${SIZES[size]} ${extra}`;

export function Button({
  variant,
  size,
  busy = false,
  icon,
  className,
  children,
  disabled,
  ...rest
}: ButtonStyle & ComponentProps<"button"> & { busy?: boolean; icon?: IconName }) {
  return (
    <button type="button" {...rest} disabled={disabled || busy} aria-busy={busy} className={buttonClass({ variant, size }, className)}>
      {busy ? <Spinner /> : icon && <Icon name={icon} />}
      {children}
    </button>
  );
}

export function LinkButton({
  variant,
  size,
  icon,
  className,
  children,
  ...rest
}: ButtonStyle & ComponentProps<typeof Link> & { icon?: IconName }) {
  return (
    <Link {...rest} className={buttonClass({ variant, size }, className)}>
      {icon && <Icon name={icon} />}
      {children}
    </Link>
  );
}

export function Card({ className = "", ...rest }: ComponentProps<"section">) {
  return <section {...rest} className={`rounded-card border border-line bg-surface p-4 sm:p-6 ${className}`} />;
}

const TONES = {
  info: { icon: "clock", colour: "text-primary", edge: "border-primary", word: "Note" },
  success: { icon: "check", colour: "text-success", edge: "border-success", word: "Done" },
  warning: { icon: "warning", colour: "text-warning", edge: "border-warning", word: "Check" },
  error: { icon: "error", colour: "text-error", edge: "border-error", word: "Problem" },
} as const satisfies Record<string, { icon: IconName; colour: string; edge: string; word: string }>;

export type Tone = keyof typeof TONES;

/** Every status message in the app. Colour is never the only signal: there is always an icon and a word. */
export function Notice({
  tone,
  title,
  children,
  live = false,
}: {
  tone: Tone;
  title?: string;
  children?: ReactNode;
  live?: boolean;
}) {
  const { icon, colour, edge, word } = TONES[tone];
  return (
    <div
      role={live ? (tone === "error" ? "alert" : "status") : undefined}
      className={`flex gap-2 rounded-button border bg-surface px-4 py-2 text-ink ${edge}`}
    >
      <Icon name={icon} className={`mt-0.5 size-5 ${colour}`} />
      <div className="min-w-0 flex-1">
        <p className="font-semibold">{title ?? word}</p>
        {children && <div className="text-ink">{children}</div>}
      </div>
    </div>
  );
}

export function StatusLabel({ tone, size = "text-small", children }: { tone: Tone; size?: "text-small" | "text-lead"; children: ReactNode }) {
  const { icon, colour } = TONES[tone];
  return (
    <span className={`inline-flex items-center gap-1 font-semibold text-ink ${size}`}>
      <Icon name={icon} className={`size-4 ${colour}`} />
      {children}
    </span>
  );
}

export function Working({ children }: { children: ReactNode }) {
  return (
    <p role="status" className="flex items-center gap-2 font-semibold text-primary">
      <Spinner />
      {children}
    </p>
  );
}

const CONTROL =
  "h-12 w-full min-w-0 rounded-button border border-muted bg-surface px-4 text-body text-ink disabled:border-line disabled:bg-line";

export const inputClass = CONTROL;

export function Field({
  label,
  problem,
  hint,
  className = "",
  children,
}: {
  label: string;
  problem?: string;
  hint?: string;
  className?: string;
  children: (props: { id: string; "aria-describedby"?: string }) => ReactNode;
}) {
  const id = useId();
  const noteId = `${id}-note`;
  return (
    <div className={`flex min-w-0 flex-col gap-1 ${className}`}>
      <label htmlFor={id} className="text-label font-semibold">
        {label}
      </label>
      {children({ id, ...(problem || hint ? { "aria-describedby": noteId } : {}) })}
      <FieldNote id={noteId} problem={problem} hint={hint} />
    </div>
  );
}

export function FieldNote({ id, problem, hint }: { id?: string; problem?: string; hint?: string }) {
  if (problem) {
    return (
      <p id={id} className="flex items-start gap-1 text-small text-ink">
        <Icon name="warning" className="mt-0.5 size-4 text-warning" />
        {problem}
      </p>
    );
  }
  return hint ? (
    <p id={id} className="text-small text-muted">
      {hint}
    </p>
  ) : null;
}

/** Buttons that are on or off, for choices with a few short options. */
export function ToggleButton({
  pressed,
  icon,
  className = "",
  children,
  ...rest
}: ComponentProps<"button"> & { pressed: boolean; icon?: IconName }) {
  return (
    <button
      type="button"
      {...rest}
      aria-pressed={pressed}
      className={`flex min-h-12 items-center justify-center gap-2 rounded-button border px-2 text-small font-semibold transition-colors ${
        pressed ? "border-primary bg-primary text-surface" : "border-muted bg-surface text-ink hover:bg-panel"
      } ${className}`}
    >
      {icon && <Icon name={icon} />}
      {children}
    </button>
  );
}

/** Text in a known language. The attribute gives screen readers the right voice and scripts the right line height. */
export function InLanguage({
  code,
  as: Tag = "span",
  className,
  children,
}: {
  code: LanguageCode;
  as?: "span" | "p" | "h1" | "h2" | "div";
  className?: string;
  children: ReactNode;
}) {
  return (
    <Tag lang={code} dir={code === "ur-IN" ? "rtl" : undefined} className={className}>
      {children}
    </Tag>
  );
}

export const languageLabel = (code: LanguageCode): string => LANGUAGES[code].name;
