import { existsSync } from "node:fs";

export function loadLocalEnv(): void {
  if (existsSync(".env.local")) process.loadEnvFile(".env.local");
}

export function sarvamKey(): string {
  loadLocalEnv();
  const key = process.env.SARVAM_API_KEY?.trim();
  if (!key) stop("SARVAM_API_KEY is not set in .env.local.");
  return key;
}

export function stop(message: string): never {
  console.error(message);
  process.exit(1);
}

export const reasonFor = (error: unknown): string => (error instanceof Error ? error.message : "Something went wrong.");
