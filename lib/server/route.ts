import { z } from "zod";
import { isValidSession, SESSION_COOKIE } from "@/lib/auth/session";
import { MAX_UPLOAD_BYTES } from "@/lib/config";
import { DatabaseError } from "@/lib/db/client";
import { MissingEnvError } from "@/lib/env";
import { AudioRejectedError } from "@/lib/sarvam/audio";
import { SarvamError } from "@/lib/sarvam/http";
import { openLive, UserError, type Live } from "./context";

export function describeError(error: unknown): { status: number; message: string } {
  if (error instanceof UserError) return { status: error.status, message: error.message };
  if (error instanceof MissingEnvError) return { status: 503, message: error.message };
  if (error instanceof AudioRejectedError) return { status: 400, message: error.message };
  if (error instanceof SarvamError) return { status: error.kind === "credits" ? 402 : 502, message: error.message };
  if (error instanceof z.ZodError) return { status: 400, message: "Some details were not filled in correctly." };
  if (error instanceof DatabaseError) {
    console.error("Database error:", error.reason);
    return { status: 500, message: error.message };
  }
  console.error("Unexpected error:", error instanceof Error ? error.name : "unknown");
  return { status: 500, message: "Something went wrong. Try again." };
}

export function errorResponse(error: unknown): Response {
  const { status, message } = describeError(error);
  return Response.json({ error: message }, { status });
}

function cookieValue(request: Request, name: string): string | undefined {
  const pair = (request.headers.get("cookie") ?? "").split(/;\s*/).find((part) => part.startsWith(`${name}=`));
  return pair?.slice(name.length + 1);
}

export interface ClinicRequest<P> extends Live {
  request: Request;
  params: P;
}

/** Wraps every signed-in route: checks the setup and the session, and turns errors into plain messages. */
export function clinicRoute<P extends Record<string, string> = Record<string, never>>(
  handler: (context: ClinicRequest<P>) => Promise<Response>,
) {
  return async (request: Request, { params }: { params: Promise<P> }): Promise<Response> => {
    try {
      const live = openLive();
      if (!isValidSession(cookieValue(request, SESSION_COOKIE), live.env)) {
        throw new UserError(401, "Your session has ended. Enter the access code again.");
      }
      // Next.js resolves params to undefined on a route without a [segment], whatever its types say.
      const resolved = ((await params) as P | undefined) ?? ({} as P);
      for (const value of Object.values(resolved)) {
        if (!z.uuid().safeParse(value).success) throw new UserError(404, "This page no longer exists.");
      }
      return await handler({ ...live, request, params: resolved });
    } catch (error) {
      return errorResponse(error);
    }
  };
}

export async function readJson<T extends z.ZodType>(request: Request, schema: T): Promise<z.infer<T>> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    throw new UserError(400, "The request was not valid.");
  }
  return schema.parse(body);
}

export async function readClips(request: Request, limit: number): Promise<{ form: FormData; clips: Blob[] }> {
  if (Number(request.headers.get("content-length") ?? 0) > MAX_UPLOAD_BYTES) {
    throw new UserError(413, "The recording is too large. Speak for a shorter time.");
  }
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    throw new UserError(400, "The recording did not arrive. Try again.");
  }
  const clips = form.getAll("audio").filter((value): value is File => value instanceof File);
  if (clips.length === 0) throw new UserError(400, "No recording was received. Try again.");
  if (clips.length > limit) throw new UserError(400, "The recording is too long. Speak for a shorter time.");
  return { form, clips };
}

/** Streams progress as one JSON object per line, so the screen can show each step as it happens. */
export function streamProgress<E extends { type: string }>(work: (send: (event: E) => void) => Promise<void>): Response {
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      const write = (event: unknown) => {
        try {
          controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
        } catch {
          // The reader has gone away. The work carries on so its result is still saved.
        }
      };
      try {
        await work(write);
      } catch (error) {
        write({ type: "error", message: describeError(error).message });
      }
      try {
        controller.close();
      } catch {
        // Already closed by the reader.
      }
    },
  });
  return new Response(body, {
    headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store" },
  });
}

export const mp3Response = (audio: Blob | Buffer): Response =>
  new Response(audio instanceof Blob ? audio : new Uint8Array(audio), {
    headers: { "Content-Type": "audio/mpeg", "Cache-Control": "private, no-store" },
  });
