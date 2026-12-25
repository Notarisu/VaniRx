import { createHash } from "node:crypto";
import { cookies } from "next/headers";
import { z } from "zod";
import { createSession, isAccessCode, SESSION_COOKIE } from "@/lib/auth/session";
import { MAX_LOGIN_ATTEMPTS, SESSION_HOURS } from "@/lib/config";
import { unwrap } from "@/lib/db/client";
import { openLive, UserError } from "@/lib/server/context";
import { errorResponse, readJson } from "@/lib/server/route";

const WINDOW_MS = 15 * 60_000;

function clientKey(request: Request): string {
  const address = (request.headers.get("x-forwarded-for") ?? "").split(",")[0]?.trim() || "unknown";
  const window = Math.floor(Date.now() / WINDOW_MS);
  return `${createHash("sha256").update(address).digest("hex").slice(0, 32)}:${window}`;
}

export async function POST(request: Request): Promise<Response> {
  try {
    const { env, db } = openLive();
    const { code } = await readJson(request, z.strictObject({ code: z.string().max(200) }));
    const client = clientKey(request);
    // Counted before the code is compared, so parallel guesses cannot get past the limit.
    const attempts = unwrap<number>(await db.rpc("count_login_attempt", { p_client: client }));
    if (attempts > MAX_LOGIN_ATTEMPTS) throw new UserError(429, "Too many wrong attempts. Wait 15 minutes, then try again.");
    if (!isAccessCode(code, env)) throw new UserError(401, "That access code is not right. Check it and try again.");
    unwrap(await db.from("api_usage").delete().eq("service", `login:${client}`));
    (await cookies()).set(SESSION_COOKIE, createSession(env), {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: SESSION_HOURS * 3600,
    });
    return Response.json({ ok: true });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function DELETE(): Promise<Response> {
  (await cookies()).delete(SESSION_COOKIE);
  return Response.json({ ok: true });
}
