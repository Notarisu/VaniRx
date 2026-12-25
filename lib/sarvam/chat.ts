import { z } from "zod";
import { callSarvam, SarvamError, type SarvamContext } from "./http";

const responseSchema = z.object({
  choices: z.array(z.object({ message: z.object({ content: z.string().nullable() }) })).min(1),
});

interface StructuredRequest<T extends z.ZodType> {
  name: string;
  schema: T;
  system: string;
  user: string;
}

export function strictJsonSchema(schema: z.ZodType): Record<string, unknown> {
  const { $schema: _dialect, ...rest } = z.toJSONSchema(schema, { target: "draft-7" });
  return rest;
}

/** Throws a SarvamError of kind "unexpected" when the reply does not match the schema. */
export async function askForJson<T extends z.ZodType>(
  ctx: SarvamContext,
  { name, schema, system, user }: StructuredRequest<T>,
): Promise<z.infer<T>> {
  const body = await callSarvam(ctx, {
    service: "chat",
    path: "/v2/chat/completions",
    timeoutMs: 45_000,
    body: {
      model: "sarvam-105b",
      reasoning_effort: null,
      temperature: 0,
      max_tokens: 4000,
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
      response_format: {
        type: "json_schema",
        json_schema: { name, strict: true, schema: strictJsonSchema(schema) },
      },
    },
  });
  const reply = responseSchema.safeParse(body);
  const content = reply.success ? reply.data.choices[0]?.message.content : null;
  if (!content) throw new SarvamError("unexpected", "chat");
  let json: unknown;
  try {
    json = JSON.parse(content);
  } catch {
    throw new SarvamError("unexpected", "chat");
  }
  const parsed = schema.safeParse(json);
  if (!parsed.success) throw new SarvamError("unexpected", "chat");
  return parsed.data;
}
