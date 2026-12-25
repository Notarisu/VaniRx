import { z } from "zod";

const rules = {
  SARVAM_API_KEY: { schema: z.string().trim().min(1), hint: "" },
  SUPABASE_URL: { schema: z.url(), hint: "must be a full https:// address" },
  SUPABASE_SECRET_KEY: { schema: z.string().trim().min(1), hint: "" },
  ACCESS_CODE: { schema: z.string().trim().min(8), hint: "must be at least 8 characters" },
  SESSION_SECRET: { schema: z.string().trim().min(32), hint: "must be at least 32 characters" },
  DAILY_CALL_LIMIT: { schema: z.coerce.number().int().positive(), hint: "must be a whole number above 0" },
} as const;

type EnvName = keyof typeof rules;

export interface LiveEnv {
  sarvamApiKey: string;
  supabaseUrl: string;
  supabaseSecretKey: string;
  accessCode: string;
  sessionSecret: string;
  dailyCallLimit: number;
}

export interface EnvProblem {
  name: EnvName;
  problem: string;
}

type EnvSource = Record<string, string | undefined>;

/** Names what is wrong with the environment. Never includes a value. */
export function envProblems(source: EnvSource = process.env): EnvProblem[] {
  return (Object.keys(rules) as EnvName[]).flatMap((name) => {
    const value = source[name];
    if (value === undefined || value.trim() === "") return [{ name, problem: "is not set" }];
    return rules[name].schema.safeParse(value).success ? [] : [{ name, problem: rules[name].hint }];
  });
}

export class MissingEnvError extends Error {
  constructor(readonly problems: EnvProblem[]) {
    super(`Live mode is not set up: ${problems.map((p) => `${p.name} ${p.problem}`).join(", ")}.`);
    this.name = "MissingEnvError";
  }
}

export function liveEnv(source: EnvSource = process.env): LiveEnv {
  const problems = envProblems(source);
  if (problems.length > 0) throw new MissingEnvError(problems);
  const read = (name: EnvName) => (source[name] ?? "").trim();
  return {
    sarvamApiKey: read("SARVAM_API_KEY"),
    supabaseUrl: read("SUPABASE_URL"),
    supabaseSecretKey: read("SUPABASE_SECRET_KEY"),
    accessCode: read("ACCESS_CODE"),
    sessionSecret: read("SESSION_SECRET"),
    dailyCallLimit: Number(read("DAILY_CALL_LIMIT")),
  };
}
