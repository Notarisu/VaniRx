import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { scriptedRun } from "./scripted";
import { demoRunSchema, type DemoRun } from "./types";

/** Uses the saved run when `npm run make-demo` has made one, and the scripted example otherwise. */
export function loadDemo(file = path.join(process.cwd(), "public", "demo", "run.json")): DemoRun {
  if (!existsSync(/*turbopackIgnore: true*/ file)) return scriptedRun();
  return demoRunSchema.parse(JSON.parse(readFileSync(/*turbopackIgnore: true*/ file, "utf8")));
}
