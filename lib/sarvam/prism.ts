import { z } from "zod";
import { callSarvam, SarvamError, type SarvamContext } from "./http";

const responseSchema = z.object({
  answers: z.record(z.string(), z.object({ noul: z.number().min(0).max(1) })),
});

/** Returns the probability of "yes" for each question ID. */
export async function askYesNo<Id extends string>(
  ctx: SarvamContext,
  state: Record<string, unknown>,
  questions: Record<Id, string>,
): Promise<Record<Id, number>> {
  const ids = Object.keys(questions) as Id[];
  const body = await callSarvam(ctx, {
    service: "prism",
    path: "/v2/systemone",
    timeoutMs: 30_000,
    body: {
      model: "sarvam-prism",
      state,
      questions: Object.fromEntries(ids.map((id) => [id, { type: "noul", instructions: questions[id] }])),
    },
  });
  const parsed = responseSchema.safeParse(body);
  if (!parsed.success) throw new SarvamError("unexpected", "prism");
  const entries = ids.map((id) => {
    const answer = parsed.data.answers[id];
    if (!answer) throw new SarvamError("unexpected", "prism");
    return [id, answer.noul] as const;
  });
  return Object.fromEntries(entries) as Record<Id, number>;
}
