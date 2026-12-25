import { Shell } from "../shell";
import { Notice } from "../ui";

const PROBLEMS = {
  unavailable: {
    title: "This link does not work any more",
    text: "It may have expired, or a newer one may have replaced it. Ask the clinic for a new link.",
  },
  changing: {
    title: "Your doctor is changing this prescription",
    text: "Do not follow the earlier instructions. Speak to the clinic, then open this page again.",
  },
  offline: { title: "This page could not be loaded", text: "Wait a moment, then open the link again." },
} as const;

export function LinkProblem({ state }: { state: keyof typeof PROBLEMS }) {
  const { title, text } = PROBLEMS[state];
  return (
    <Shell>
      <div className="mx-auto flex max-w-2xl flex-col gap-6 text-lead">
        <h1 className="text-title font-bold">{title}</h1>
        <Notice tone="warning" title="Please ask your doctor or pharmacist">
          {text}
        </Notice>
      </div>
    </Shell>
  );
}
