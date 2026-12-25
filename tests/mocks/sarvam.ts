export interface SarvamCall {
  path: string;
  headers: Headers;
  form: FormData | null;
  json: Record<string, unknown> | null;
}

type Answer = unknown | Response;
type Handler = (call: SarvamCall) => Answer;

/** One second of a quiet tone, so a real browser can decode and play what the mock returns. */
export function toneWav(): Buffer {
  const rate = 8000;
  const data = Buffer.alloc(rate * 2);
  for (let i = 0; i < rate; i += 1) data.writeInt16LE(Math.round(Math.sin(i / 6) * 1500), i * 2);
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + data.length, 4);
  header.write("WAVEfmt ", 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(rate, 24);
  header.writeUInt32LE(rate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(data.length, 40);
  return Buffer.concat([header, data]);
}

export const chatReply = (value: unknown) => ({ choices: [{ message: { content: JSON.stringify(value) } }] });

export const schemaName = (call: SarvamCall): string =>
  (call.json?.response_format as { json_schema: { name: string } }).json_schema.name;

export const userText = (call: SarvamCall): string =>
  ((call.json?.messages as { content: string }[])[1]?.content ?? "").replace(/<\/?[a-z_]+>/g, "").trim();

export const prismAnswers = (call: SarvamCall, overrides: Record<string, number> = {}) => ({
  model: "sarvam-prism",
  answers: Object.fromEntries(
    Object.keys(call.json?.questions as object).map((id) => [id, { type: "noul", noul: overrides[id] ?? 0.97 }]),
  ),
  usage: { input_tokens: 1, output_tokens: 0 },
});

export function createSarvamMock(handlers: Record<string, Handler> = {}) {
  const calls: SarvamCall[] = [];
  const defaults: Record<string, Handler> = {
    "/v2/systemone": (call) => prismAnswers(call),
    "/text-to-speech": () => ({ request_id: "mock", audios: [toneWav().toString("base64")] }),
  };
  const active = { ...defaults, ...handlers };

  async function handle(request: Request): Promise<Response> {
    const path = new URL(request.url).pathname;
    const isForm = request.headers.get("content-type")?.includes("multipart/form-data") ?? false;
    const call: SarvamCall = {
      path,
      headers: request.headers,
      form: isForm ? await request.formData() : null,
      json: isForm ? null : ((await request.json()) as Record<string, unknown>),
    };
    calls.push(call);
    const handler = active[path];
    if (!handler) return Response.json({ error: { message: `No mock for ${path}`, code: "not_found_error" } }, { status: 404 });
    const answer = await handler(call);
    return answer instanceof Response ? answer : Response.json(answer);
  }

  return {
    calls,
    handle,
    on(path: string, handler: Handler) {
      active[path] = handler;
    },
    callsTo: (path: string) => calls.filter((call) => call.path === path),
  };
}

export type SarvamMock = ReturnType<typeof createSarvamMock>;
