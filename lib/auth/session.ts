import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { SESSION_HOURS } from "@/lib/config";
import type { LiveEnv } from "@/lib/env";

export const SESSION_COOKIE = "vanirx_session";

type SessionEnv = Pick<LiveEnv, "sessionSecret" | "accessCode">;

const digest = (text: string) => createHash("sha256").update(text).digest();

/** The access code is part of the signature, so changing the code signs everyone out. */
const sign = (expires: string, env: SessionEnv) =>
  createHmac("sha256", env.sessionSecret).update(`${expires}:${env.accessCode}`).digest("base64url");

export function createSession(env: SessionEnv, now = Date.now()): string {
  const expires = String(now + SESSION_HOURS * 3_600_000);
  return `${expires}.${sign(expires, env)}`;
}

export function isValidSession(value: string | undefined, env: SessionEnv, now = Date.now()): boolean {
  const [expires, signature, extra] = (value ?? "").split(".");
  if (!expires || !signature || extra !== undefined || !/^\d+$/.test(expires)) return false;
  return timingSafeEqual(digest(signature), digest(sign(expires, env))) && Number(expires) > now;
}

export const isAccessCode = (given: string, env: SessionEnv): boolean =>
  timingSafeEqual(digest(given.trim()), digest(env.accessCode));
