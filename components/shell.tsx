import Link from "next/link";
import type { ReactNode } from "react";
import { APP_NAME, PROTOTYPE_NOTICE } from "@/lib/config";
import { Icon } from "./icons";

export function Logo() {
  return (
    <span className="inline-flex items-center gap-2 text-card font-bold">
      <svg viewBox="0 0 32 32" aria-hidden="true" className="size-8">
        <rect width="32" height="32" rx="8" className="fill-primary" />
        <rect x="8" y="7" width="8" height="18" rx="4" className="fill-surface" />
        <path d="M8 16h8" className="stroke-primary" strokeWidth="2" />
        <path d="M20 12a6 6 0 0 1 0 8M23.5 9a11 11 0 0 1 0 14" className="stroke-logo" strokeWidth="2.5" strokeLinecap="round" fill="none" />
      </svg>
      {APP_NAME}
    </span>
  );
}

export function PrototypeNotice() {
  return <p className="bg-panel px-4 py-1 text-center text-small font-semibold text-ink">{PROTOTYPE_NOTICE}</p>;
}

export function Shell({ actions, children }: { actions?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-10 focus:bg-surface focus:p-2"
      >
        Skip to content
      </a>
      <PrototypeNotice />
      <header className="no-print border-b border-line">
        <div className="mx-auto flex min-h-16 max-w-[1200px] items-center justify-between gap-4 px-4 sm:px-6">
          <Link href="/" className="flex min-h-11 items-center rounded-button">
            <Logo />
          </Link>
          {actions}
        </div>
      </header>
      <main id="main" className="mx-auto w-full max-w-[1200px] flex-1 px-4 py-6 sm:px-6 sm:py-8">
        {children}
      </main>
      <footer className="no-print border-t border-line">
        <p className="mx-auto max-w-[1200px] px-4 py-4 text-small text-muted sm:px-6">Powered by Sarvam AI</p>
      </footer>
    </div>
  );
}

const STEPS = ["Talk", "Prescribe", "Explain"] as const;
export type Step = (typeof STEPS)[number];

/** Shows where the visit is. A step with a link can be opened again. */
export function StepNav({ current, links = {} }: { current: Step; links?: Partial<Record<Step, string>> }) {
  const currentIndex = STEPS.indexOf(current);
  return (
    <nav aria-label="Visit progress">
      <ol className="flex items-center gap-2 sm:gap-4">
        {STEPS.map((step, index) => {
          const done = index < currentIndex;
          const active = index === currentIndex;
          const href = active ? undefined : links[step];
          const content = (
            <>
              <span
                className={`flex size-6 items-center justify-center rounded-full border text-label font-semibold ${
                  active ? "border-primary bg-primary text-surface" : "border-muted text-ink"
                }`}
              >
                {done ? <Icon name="check" className="size-4" /> : index + 1}
              </span>
              <span className={href ? "underline underline-offset-4" : ""}>{step}</span>
              {done && <span className="sr-only">(done)</span>}
            </>
          );
          const style = `flex min-h-11 items-center gap-2 rounded-button text-small ${active ? "font-semibold text-ink" : "text-muted"}`;
          return (
            <li key={step} className="flex items-center gap-2 sm:gap-4" aria-current={active ? "step" : undefined}>
              {index > 0 && <span aria-hidden="true" className="h-px w-3 bg-muted sm:w-8" />}
              {href ? (
                <Link href={href} className={style}>
                  {content}
                </Link>
              ) : (
                <span className={style}>{content}</span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
