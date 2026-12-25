import type { DictationOutcome, EvalResult, LineScore, RiskyOutcome } from "./run";

const KINDS: Record<RiskyOutcome["kind"], string> = {
  negation: "Negation",
  start_stop: "Stop or start",
  numbers: "Numbers",
  body_side: "Body side",
};

const outOf = (part: number, whole: number) => `${part} of ${whole}`;
const quote = (text: string | null | undefined) => (text ? `"${text.replace(/\s+/g, " ")}"` : "nothing");

function voices(result: EvalResult): string {
  const scored = [...result.dictations, ...result.risky].filter(({ error }) => !error);
  const synthetic = scored.filter((outcome) => outcome.synthetic).length;
  if (synthetic === 0) return "Every clip was a real recording.";
  const share = synthetic === scored.length ? "Every clip" : `${outOf(synthetic, scored.length)} clips`;
  return `${share} used a synthetic Bulbul voice. Real speech, with accents and clinic noise, is harder, so expect lower scores with real people.`;
}

export function summary(result: EvalResult): string {
  const lines = result.dictations.flatMap((outcome) => outcome.lines ?? []);
  const right = (field: "medicine" | "strength" | "schedule") => outOf(lines.filter((line) => line[field]).length, lines.length);
  const risky = result.risky.filter(({ error }) => !error);
  const failed = [...result.dictations, ...result.risky].filter(({ error }) => error).length;
  return [
    "| Dictation | Correct |",
    "|---|---|",
    `| Medicine | ${right("medicine")} lines |`,
    `| Strength | ${right("strength")} lines |`,
    `| Schedule | ${right("schedule")} lines |`,
    "",
    "| Risky sentences | Planted mistakes caught | App's own translation held back |",
    "|---|---|---|",
    ...Object.entries(KINDS).map(([kind, name]) => {
      const group = risky.filter((outcome) => outcome.kind === kind);
      const caught = group.filter((outcome) => outcome.caught).length;
      return `| ${name} | ${outOf(caught, group.length)} | ${outOf(group.filter((outcome) => outcome.flags?.length).length, group.length)} |`;
    }),
    "",
    `Cases that could not be scored because a service failed: ${failed}.`,
    "",
    voices(result),
  ].join("\n");
}

const describe = (line: NonNullable<LineScore["got"]>) =>
  `${line.medicine ?? "no medicine"}, ${line.strength ?? "no strength"}, ${line.times.join(" and ") || "no time of day"}`;

function dictationFailure(outcome: DictationOutcome): string[] {
  const { id, said, wrote, lines = [], extra = [] } = outcome;
  const problems = lines.flatMap((line) => {
    if (line.medicine && line.strength && line.schedule) return [];
    const wrong = (["medicine", "strength", "schedule"] as const).filter((field) => !line[field]);
    const got = line.got ? describe(line.got) : "no matching line";
    return [`  - Wrong ${wrong.join(", ")}. Expected ${describe(line.expected)}. Got ${got}.`];
  });
  if (extra.length > 0) problems.push(`  - Extra lines: ${extra.join(", ")}.`);
  return problems.length === 0 ? [] : [`- **${id}** said ${quote(said)}, Dictate wrote ${quote(wrote)}`, ...problems];
}

function section(title: string, lines: string[]): string[] {
  return [`## ${title}`, "", ...(lines.length > 0 ? lines : ["None."]), ""];
}

export function report(result: EvalResult, date: Date): string {
  const day = new Intl.DateTimeFormat("en-GB", { dateStyle: "long", timeZone: "Asia/Kolkata" }).format(date);
  const { dictations, risky } = result;
  return [
    "# Evaluation results",
    "",
    `Date: ${day}`,
    "",
    `Cases: ${dictations.length} dictations and ${risky.length} risky sentences.`,
    "",
    summary(result),
    "",
    "A strength or time of day that the doctor did not say is correct only when the app leaves it empty. \"Planted mistakes\" are the same sentences with a dangerous error added. \"Held back\" counts translations the app stopped, which can be a real mistake or a false alarm. No fluent speaker has judged the translations that passed.",
    "",
    ...section("Dictation failures", dictations.filter(({ error }) => !error).flatMap(dictationFailure)),
    ...section(
      "Planted mistakes that were missed",
      risky
        .filter((outcome) => outcome.caught === false)
        .map((outcome) => `- **${outcome.id}** ${quote(outcome.text)} changed to ${quote(outcome.altered)}`),
    ),
    ...section(
      "Translations held back",
      risky
        .filter((outcome) => outcome.flags?.length)
        .map(
          (outcome) =>
            `- **${outcome.id}** ${quote(outcome.text)}, heard as ${quote(outcome.heard)}, translated as ${quote(outcome.translation)}, came back as ${quote(outcome.back)}. ${outcome.flags?.join(" ")}`,
        ),
    ),
    ...section(
      "Cases that could not be scored",
      [...dictations, ...risky].filter(({ error }) => error).map(({ id, error }) => `- **${id}** ${error}`),
    ),
  ].join("\n");
}

const START = "<!-- eval:start -->";
const END = "<!-- eval:end -->";

/** Puts the counts in the README, so judges see them without opening another file. */
export function updateReadme(readme: string, result: EvalResult): string {
  const start = readme.indexOf(START);
  const end = readme.indexOf(END);
  if (start < 0 || end < start) return readme;
  return `${readme.slice(0, start + START.length)}\n${summary(result)}\n${readme.slice(end)}`;
}
