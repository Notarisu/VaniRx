import { readFile, writeFile } from "node:fs/promises";
import { DICTATIONS, RISKY_SENTENCES } from "@/eval/cases";
import { report, summary, updateReadme } from "@/eval/report";
import { runEval } from "@/eval/run";
import { clipSource } from "@/eval/voices";
import { reasonFor, sarvamKey, stop } from "./env";

const ctx = { apiKey: sarvamKey() };
const total = DICTATIONS.length + RISKY_SENTENCES.length;
let done = 0;

try {
  const result = await runEval(
    ctx,
    clipSource(ctx, "eval/recordings", "eval/.cache"),
    { dictations: DICTATIONS, risky: RISKY_SENTENCES },
    (id) => console.log(`${(done += 1)} of ${total}: ${id}`),
  );
  await writeFile("eval/results.md", report(result, new Date()));
  await writeFile("README.md", updateReadme(await readFile("README.md", "utf8"), result));
  console.log(`\n${summary(result)}\n\nSaved to eval/results.md. The counts are also in README.md.`);
} catch (error) {
  stop(`${reasonFor(error)} Nothing was saved to eval/results.md.`);
}
