import { createSession, SESSION_COOKIE } from "@/lib/auth/session";
import { createSarvamMock, type SarvamMock } from "./sarvam";
import { createSupabaseMock, type SupabaseMock } from "./supabase";

export const TEST_ENV = {
  SARVAM_API_KEY: "test-sarvam-key",
  SUPABASE_URL: "https://mock.supabase.co",
  SUPABASE_SECRET_KEY: "sb_secret_test",
  ACCESS_CODE: "clinic-test-code",
  SESSION_SECRET: "test-session-secret-with-plenty-of-length",
  DAILY_CALL_LIMIT: "500",
} as const;

/** Sends every outgoing request to a mock. Anything else fails loudly. */
export function mockFetch(sarvam: SarvamMock, supabase: SupabaseMock): typeof fetch {
  return async (input, init) => {
    const request = new Request(input, init);
    const { host } = new URL(request.url);
    if (host === "api.sarvam.ai") return sarvam.handle(request);
    if (host === "mock.supabase.co") return supabase.handle(request);
    throw new Error(`Unexpected request to ${host}`);
  };
}

export async function createWorld() {
  const sarvam = createSarvamMock();
  const supabase = await createSupabaseMock();
  Object.assign(process.env, TEST_ENV);
  globalThis.fetch = mockFetch(sarvam, supabase);
  return { sarvam, supabase };
}

export type World = Awaited<ReturnType<typeof createWorld>>;

const sessionCookie = () =>
  `${SESSION_COOKIE}=${createSession({ sessionSecret: TEST_ENV.SESSION_SECRET, accessCode: TEST_ENV.ACCESS_CODE })}`;

export function clinicRequest(method: string, body?: unknown, signedIn = true): Request {
  const isForm = body instanceof FormData;
  return new Request("https://app.test/api", {
    method,
    headers: {
      ...(signedIn ? { cookie: sessionCookie() } : {}),
      ...(body === undefined || isForm ? {} : { "Content-Type": "application/json" }),
    },
    ...(body === undefined ? {} : { body: isForm ? body : JSON.stringify(body) }),
  });
}

export const withParams = <P>(params: P) => ({ params: Promise.resolve(params) });

export function recording(extra: Record<string, string> = {}, type = "audio/webm;codecs=opus"): FormData {
  const form = new FormData();
  form.append("audio", new File([new Uint8Array([1, 2, 3])], "clip", { type }));
  for (const [name, value] of Object.entries(extra)) form.set(name, value);
  return form;
}

export async function readEvents<E>(response: Response): Promise<E[]> {
  return (await response.text())
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line) as E);
}
