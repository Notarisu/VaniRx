import { checkKeys } from "@/lib/key-checks";
import { loadLocalEnv } from "./env";

loadLocalEnv();
const checks = await checkKeys(process.env);
for (const { name, problem } of checks) console.log(`${name}: ${problem ?? "OK"}`);
if (checks.some(({ problem }) => problem)) process.exitCode = 1;
