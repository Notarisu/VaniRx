import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { plainAudioType } from "@/lib/sarvam/audio";
import { speak } from "@/lib/sarvam/bulbul";
import { askForJson, strictJsonSchema } from "@/lib/sarvam/chat";
import { dictate } from "@/lib/sarvam/dictate";
import { SarvamError, type SarvamContext } from "@/lib/sarvam/http";
import { askYesNo } from "@/lib/sarvam/prism";
import { transcribe } from "@/lib/sarvam/saaras";
import { translateBack } from "@/lib/sarvam/translate";
import { extractionSchema } from "@/lib/rx/extract";
import { toDictateLanguage } from "@/lib/languages";
import { chatReply, createSarvamMock } from "./mocks/sarvam";

const realFetch = globalThis.fetch;
const waits: number[] = [];
const ctx: SarvamContext = { apiKey: "test-key", sleep: async (ms) => void waits.push(ms) };
const clip = new Blob([new Uint8Array([1])], { type: "audio/webm;codecs=opus" });

function withMock(handlers: Parameters<typeof createSarvamMock>[0]) {
  const mock = createSarvamMock(handlers);
  globalThis.fetch = (input, init) => mock.handle(new Request(input, init));
  return mock;
}

afterEach(() => {
  globalThis.fetch = realFetch;
  waits.length = 0;
});

describe("request shapes", () => {
  it("sends speech to Saaras with a plain audio type", async () => {
    const mock = withMock({ "/speech-to-text": () => ({ transcript: " வணக்கம் " }) });
    expect(await transcribe(ctx, clip, "ta-IN")).toBe("வணக்கம்");
    const [call] = mock.calls;
    expect(call?.headers.get("api-subscription-key")).toBe("test-key");
    expect(call?.form?.get("model")).toBe("saaras:v4");
    expect(call?.form?.get("mode")).toBe("transcribe");
    const file = call?.form?.get("file") as File;
    expect([file.type, file.name]).toEqual(["audio/webm", "recording.webm"]);
  });

  it("sends Dictate a JSON vocabulary, leaves out unused fields and converts Odia", async () => {
    const mock = withMock({ "/v2/dictate": () => ({ transcript: "a", text: "b", corrections: [], degraded: null }) });
    await dictate(ctx, clip, "od-IN", [{ word: "Azithromycin" }]);
    await dictate(ctx, clip, "hi-IN", []);
    expect(mock.calls[0]?.form?.get("language_code")).toBe("or-IN");
    expect(JSON.parse(String(mock.calls[0]?.form?.get("vocabulary")))).toEqual([{ word: "Azithromycin" }]);
    expect([...(mock.calls[1]?.form?.keys() ?? [])].sort()).toEqual(["file", "language_code", "mode"]);
    expect(toDictateLanguage("ta-IN")).toBe("ta-IN");
  });

  it("asks the language model for strict JSON with reasoning off", async () => {
    const mock = withMock({ "/v1/chat/completions": () => chatReply({ ok: true }) });
    const schema = z.strictObject({ ok: z.boolean() });
    expect(await askForJson(ctx, { name: "test", schema, system: "s", user: "u" })).toEqual({ ok: true });
    expect(mock.calls[0]?.json).toMatchObject({
      model: "sarvam-105b",
      reasoning_effort: null,
      response_format: { type: "json_schema", json_schema: { name: "test", strict: true } },
    });
  });

  it("builds a schema that strict mode accepts: every key required, nothing extra", () => {
    const visit = (node: unknown): void => {
      if (Array.isArray(node)) return node.forEach(visit);
      if (typeof node !== "object" || node === null) return;
      const { type, properties, required, additionalProperties } = node as Record<string, unknown>;
      if (type === "object" && properties) {
        expect(additionalProperties).toBe(false);
        expect(required).toEqual(Object.keys(properties as object));
      }
      Object.values(node).forEach(visit);
    };
    visit(strictJsonSchema(extractionSchema));
  });

  it("uses the documented models for translation, meaning and speech", async () => {
    const mock = withMock({ "/translate": () => ({ translated_text: "x" }) });
    await translateBack(ctx, "text", "ta-IN", "hi-IN");
    await askYesNo(ctx, { a: 1 }, { same: "Same?" });
    await speak(ctx, "வணக்கம்", "ta-IN");
    expect(mock.calls[0]?.json).toMatchObject({ model: "sarvam-translate:v1", numerals_format: "international" });
    expect(mock.calls[1]?.json).toMatchObject({ model: "sarvam-prism", questions: { same: { type: "noul", instructions: "Same?" } } });
    expect(mock.calls[2]?.json).toMatchObject({
      model: "bulbul:v4-flash",
      speaker: "gokul_ta_narration",
      output_audio_codec: "mp3",
      speech_sample_rate: 24000,
    });
  });

  it("accepts the audio types that Chrome and Safari record", () => {
    expect(["audio/webm;codecs=opus", "audio/mp4; codecs=mp4a.40.2", "video/webm"].map(plainAudioType)).toEqual([
      "audio/webm",
      "audio/mp4",
      "audio/webm",
    ]);
  });
});

describe("failures", () => {
  const failing = (statuses: number[], headers: Record<string, string> = {}, code = "") => {
    const queue = [...statuses];
    return withMock({
      "/translate": () => {
        const status = queue.shift();
        return status ? Response.json({ error: { message: "no", code } }, { status, headers }) : { translated_text: "ok" };
      },
    });
  };
  const call = () => translateBack(ctx, "text", "ta-IN", "hi-IN");
  const kindOf = async (promise: Promise<unknown>) => promise.then(() => "ok", (error: SarvamError) => error.kind);

  it("waits as long as Retry-After asks, then succeeds", async () => {
    failing([429, 503], { "retry-after": "2" });
    expect(await call()).toBe("ok");
    expect(waits).toEqual([2000, 2000]);
  });

  it("backs off when there is no Retry-After, and gives up after three retries", async () => {
    const mock = failing([429, 429, 429, 429, 429]);
    expect(await kindOf(call())).toBe("busy");
    expect(mock.calls).toHaveLength(4);
    expect(waits[1]).toBeGreaterThan(waits[0] ?? 0);
  });

  it("does not hold the doctor for a very long Retry-After", async () => {
    failing([429], { "retry-after": "120" });
    expect(await kindOf(call())).toBe("busy");
    expect(waits).toEqual([]);
  });

  it("retries 500 and 502 only once", async () => {
    expect(await kindOf((failing([500]), call()))).toBe("ok");
    const mock = failing([502, 502]);
    expect(await kindOf(call())).toBe("busy");
    expect(mock.calls).toHaveLength(2);
  });

  it("explains 402 and empty quota as out of credits, without retrying", async () => {
    const mock = failing([402]);
    await expect(call()).rejects.toThrow(/out of credits/);
    expect(mock.calls).toHaveLength(1);
    failing([429], {}, "insufficient_quota_error");
    expect(await kindOf(call())).toBe("credits");
  });

  it("reports a timeout", async () => {
    globalThis.fetch = () => Promise.reject(new DOMException("late", "TimeoutError"));
    expect(await kindOf(call())).toBe("timeout");
  });

  it("counts every attempt, retries included", async () => {
    failing([500]);
    const beforeCall = vi.fn(async () => {});
    await translateBack({ ...ctx, beforeCall }, "text", "ta-IN", "hi-IN");
    expect(beforeCall).toHaveBeenCalledTimes(2);
  });

  it("never puts the key in an error message", async () => {
    failing([401]);
    await expect(call()).rejects.toSatisfy((error: Error) => !error.message.includes("test-key"));
  });
});
