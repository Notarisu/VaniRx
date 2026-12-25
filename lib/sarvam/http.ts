const BASE_URL = "https://api.sarvam.ai";
const MAX_BUSY_RETRIES = 3;
const MAX_WAIT_MS = 8_000;

export type SarvamService = "saaras" | "dictate" | "chat" | "translate" | "prism" | "bulbul";

export type SarvamErrorKind = "credits" | "key" | "busy" | "timeout" | "network" | "rejected" | "unexpected";

const MESSAGES: Record<SarvamErrorKind, string> = {
  credits: "Sarvam is out of credits. Add credits to the Sarvam account, then try again.",
  key: "Sarvam did not accept the API key.",
  busy: "Sarvam is busy right now. Wait a moment, then try again.",
  timeout: "Sarvam took too long to answer. Try again.",
  network: "Could not reach Sarvam. Check the internet connection, then try again.",
  rejected: "Sarvam could not process this request.",
  unexpected: "Sarvam sent an answer the app could not read. Try again.",
};

export class SarvamError extends Error {
  constructor(
    readonly kind: SarvamErrorKind,
    readonly service: SarvamService,
    readonly status?: number,
    detail?: string,
  ) {
    super(detail ? `${MESSAGES[kind]} (${detail})` : MESSAGES[kind]);
    this.name = "SarvamError";
  }
}

export interface SarvamContext {
  apiKey: string;
  /** Runs before every attempt, retries included. Throws to stop the call. */
  beforeCall?: (service: SarvamService) => Promise<void>;
  sleep?: (ms: number) => Promise<void>;
}

interface SarvamRequest {
  service: SarvamService;
  path: string;
  timeoutMs: number;
  body: FormData | Record<string, unknown>;
}

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function retryAfterMs(header: string | null): number | null {
  if (!header) return null;
  const seconds = Number(header);
  if (Number.isFinite(seconds)) return Math.max(0, seconds * 1000);
  const date = Date.parse(header);
  return Number.isNaN(date) ? null : Math.max(0, date - Date.now());
}

async function readError(response: Response): Promise<{ code: string; message: string }> {
  try {
    const body = (await response.json()) as { error?: { code?: unknown; message?: unknown } };
    return { code: String(body.error?.code ?? ""), message: String(body.error?.message ?? "").slice(0, 200) };
  } catch {
    return { code: "", message: "" };
  }
}

export async function callSarvam(ctx: SarvamContext, request: SarvamRequest): Promise<unknown> {
  const { service, path, timeoutMs, body } = request;
  const sleep = ctx.sleep ?? defaultSleep;
  const isForm = body instanceof FormData;
  let busyRetries = 0;
  let serverRetries = 0;

  for (;;) {
    await ctx.beforeCall?.(service);

    let response: Response;
    try {
      response = await fetch(`${BASE_URL}${path}`, {
        method: "POST",
        headers: {
          "api-subscription-key": ctx.apiKey,
          ...(isForm ? {} : { "Content-Type": "application/json" }),
        },
        body: isForm ? body : JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs),
        cache: "no-store",
        redirect: "error",
      });
    } catch (error) {
      const timedOut = error instanceof Error && error.name === "TimeoutError";
      throw new SarvamError(timedOut ? "timeout" : "network", service);
    }

    if (response.ok) {
      try {
        return await response.json();
      } catch {
        throw new SarvamError("unexpected", service, response.status);
      }
    }

    const { status } = response;
    const { code, message } = await readError(response);
    if (status === 402 || code === "insufficient_quota_error") throw new SarvamError("credits", service, status);
    if (status === 401 || status === 403) throw new SarvamError("key", service, status);

    if (status === 429 || status === 503) {
      const wait = retryAfterMs(response.headers.get("retry-after")) ?? 500 * 2 ** busyRetries + Math.random() * 250;
      if (busyRetries >= MAX_BUSY_RETRIES || wait > MAX_WAIT_MS) throw new SarvamError("busy", service, status);
      busyRetries += 1;
      await sleep(wait);
      continue;
    }

    if ((status === 500 || status === 502) && serverRetries < 1) {
      serverRetries += 1;
      await sleep(300);
      continue;
    }

    throw new SarvamError(status >= 500 ? "busy" : "rejected", service, status, message || undefined);
  }
}
