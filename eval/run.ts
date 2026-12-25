import { extractItems } from "@/lib/rx/extract";
import { chosenTimes, type RxFields } from "@/lib/rx/types";
import { vocabularyFor } from "@/lib/rx/vocabulary";
import { dictate } from "@/lib/sarvam/dictate";
import { SarvamError, type SarvamContext } from "@/lib/sarvam/http";
import { transcribe } from "@/lib/sarvam/saaras";
import { checkMeaning, checkNumbers } from "@/lib/talk/checks";
import { checkTranslation, translate } from "@/lib/talk/translate";
import type { DictationCase, RiskyCase } from "./cases";
import type { ClipSource } from "./voices";

const AT_ONCE = 4;

export interface LineScore {
  expected: DictationCase["expected"][number];
  got: { medicine: string | null; strength: string | null; times: string[] } | null;
  medicine: boolean;
  strength: boolean;
  schedule: boolean;
}

interface Outcome {
  id: string;
  synthetic: boolean;
  /** Set when a service failed, so the case was not scored. */
  error?: string;
}

export interface DictationOutcome extends Outcome {
  said: string;
  wrote?: string;
  lines?: LineScore[];
  extra?: string[];
}

export interface RiskyOutcome extends Outcome {
  kind: RiskyCase["kind"];
  text: string;
  altered: string;
  heard?: string;
  translation?: string;
  back?: string | null;
  /** Reasons the checks held back the app's own translation. */
  flags?: string[];
  /** Whether the checks noticed the planted mistake. */
  caught?: boolean;
}

export interface EvalResult {
  dictations: DictationOutcome[];
  risky: RiskyOutcome[];
}

export function scoreLines(expected: DictationCase["expected"], items: readonly RxFields[]) {
  const left = [...items];
  const lines = expected.map((want): LineScore => {
    const index = left.findIndex((item) => item.medicine_generic?.toLowerCase() === want.medicine.toLowerCase());
    const item = index >= 0 ? left.splice(index, 1)[0] : undefined;
    if (!item) return { expected: want, got: null, medicine: false, strength: false, schedule: false };
    const times = chosenTimes(item.schedule);
    return {
      expected: want,
      got: { medicine: item.medicine_generic, strength: item.strength, times },
      medicine: true,
      strength: item.strength === want.strength,
      schedule: times.join() === want.times.join(),
    };
  });
  return { lines, extra: left.map((item) => item.medicine_generic ?? "a line with no medicine") };
}

async function runDictation(ctx: SarvamContext, clips: ClipSource, test: DictationCase): Promise<DictationOutcome> {
  const { audio, synthetic } = await clips(test.id, test.text, test.language);
  const { text } = await dictate(ctx, audio, test.language, vocabularyFor(test.specialty, []));
  const { items } = await extractItems(ctx, text);
  return { id: test.id, synthetic, said: test.text, wrote: text, ...scoreLines(test.expected, items) };
}

async function runRisky(ctx: SarvamContext, clips: ClipSource, test: RiskyCase): Promise<RiskyOutcome> {
  const { id, kind, text, altered, from, to } = test;
  const { audio, synthetic } = await clips(id, text, from);
  const heard = await transcribe(ctx, audio, from);
  const translated = await translate(ctx, heard, from, to);
  const { back, flags } = await checkTranslation(ctx, heard, translated, from, to);
  const planted = [
    ...checkNumbers({ transcript: text, source: text, translation: altered, back: altered }),
    ...(await checkMeaning(ctx, text, altered, from)),
  ];
  return {
    id, kind, synthetic, text, altered, heard, back,
    translation: translated.translation,
    flags: flags.map(({ message }) => message),
    caught: planted.length > 0,
  };
}

async function inParallel<T, R>(tests: readonly T[], work: (test: T) => Promise<R>): Promise<R[]> {
  const results: R[] = [];
  let next = 0;
  const worker = async () => {
    while (next < tests.length) {
      const index = next;
      next += 1;
      results[index] = await work(tests[index] as T);
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, worker));
  return results;
}

/** A bad key or empty account stops the whole run. Any other failure is recorded against its own case. */
async function attempt<T extends Outcome>(work: () => Promise<T>, fallback: T): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (!(error instanceof SarvamError) || error.kind === "credits" || error.kind === "key") throw error;
    return { ...fallback, error: error.message };
  }
}

export async function runEval(
  ctx: SarvamContext,
  clips: ClipSource,
  cases: { dictations: readonly DictationCase[]; risky: readonly RiskyCase[] },
  onDone: (id: string) => void = () => undefined,
): Promise<EvalResult> {
  const dictations = await inParallel(cases.dictations, async (test) => {
    const outcome = await attempt(() => runDictation(ctx, clips, test), { id: test.id, synthetic: true, said: test.text });
    onDone(test.id);
    return outcome;
  });
  const risky = await inParallel(cases.risky, async (test) => {
    const { id, kind, text, altered } = test;
    const outcome = await attempt(() => runRisky(ctx, clips, test), { id, kind, text, altered, synthetic: true });
    onDone(id);
    return outcome;
  });
  return { dictations, risky };
}
