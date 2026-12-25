import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { recordDemo } from "@/lib/demo/record";
import { reasonFor, sarvamKey, stop } from "./env";

const folder = path.join("public", "demo");

try {
  const { run, files } = await recordDemo({ apiKey: sarvamKey() }, new Date(), (step) => console.log(step));
  await mkdir(folder, { recursive: true });
  for (const [name, audio] of files) await writeFile(path.join(folder, name), audio);
  await writeFile(path.join(folder, "run.json"), `${JSON.stringify(run, null, 2)}\n`);
  const held = run.turns.filter(({ status }) => status === "flagged").length;
  console.log(`Saved the demo to public/demo.${held > 0 ? ` The checks flagged ${held} of ${run.turns.length} translations, and the demo shows this.` : ""}`);
} catch (error) {
  stop(`${reasonFor(error)} Nothing was saved.`);
}
