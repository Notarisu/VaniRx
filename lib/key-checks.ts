import { AUDIO_BUCKET, connect } from "@/lib/db/client";
import { envProblems } from "@/lib/env";
import { speak } from "@/lib/sarvam/bulbul";
import { askForJson } from "@/lib/sarvam/chat";
import { dictate } from "@/lib/sarvam/dictate";
import type { SarvamContext } from "@/lib/sarvam/http";
import { askYesNo } from "@/lib/sarvam/prism";
import { transcribe } from "@/lib/sarvam/saaras";
import { translateBack } from "@/lib/sarvam/translate";
import { z } from "zod";

export interface KeyCheck {
  name: string;
  /** Null means OK. */
  problem: string | null;
}

type Source = Record<string, string | undefined>;

const TABLES = ["doctors", "patients", "encounters", "turns", "prescriptions", "rx_items", "patient_audio", "audit_log", "api_usage"];

async function checkDatabase(url: string, secretKey: string): Promise<string | null> {
  const db = connect({ supabaseUrl: url, supabaseSecretKey: secretKey });
  const results = await Promise.all(TABLES.map(async (table) => ({ table, ...(await db.from(table).select("*").limit(1)) })));
  const failed = results.find(({ error }) => error);
  if (failed?.error) {
    if (failed.status === 401 || failed.status === 403) return "Supabase did not accept SUPABASE_SECRET_KEY.";
    if (failed.status === 404) return `The table "${failed.table}" is missing. Run supabase/schema.sql in the SQL editor.`;
    return failed.status === 0 ? "Could not reach Supabase. Check SUPABASE_URL." : "Supabase refused the request.";
  }
  const bucket = await db.storage.getBucket(AUDIO_BUCKET);
  if (bucket.error) return `The storage bucket "${AUDIO_BUCKET}" is missing. Run supabase/schema.sql in the SQL editor.`;
  return bucket.data.public ? `The storage bucket "${AUDIO_BUCKET}" is public. Make it private.` : null;
}

const reason = (error: unknown) => (error instanceof Error ? error.message : "It did not work.");

async function problemWith(work: () => Promise<unknown>): Promise<string | null> {
  try {
    await work();
    return null;
  } catch (error) {
    return reason(error);
  }
}

/** One tiny call per service. Bulbul goes first because its clip is what the two speech services listen to. */
export async function checkKeys(source: Source): Promise<KeyCheck[]> {
  const problems = new Map(envProblems(source).map(({ name, problem }) => [name, `${name} ${problem}.`]));
  const settings = [...problems.values()];
  const checks: KeyCheck[] = [{ name: "Settings", problem: settings.length > 0 ? settings.join(" ") : null }];

  const noKey = problems.get("SARVAM_API_KEY");
  const ctx: SarvamContext = { apiKey: (source.SARVAM_API_KEY ?? "").trim() };
  let clip: Blob | null = null;
  const withClip = (work: (audio: Blob) => Promise<unknown>) => async () => {
    if (!clip) throw new Error("Not tried, because Bulbul did not make a test clip.");
    await work(clip);
  };
  const speech = noKey ?? (await problemWith(async () => {
    clip = new Blob([new Uint8Array(await speak(ctx, "Hello.", "en-IN"))], { type: "audio/mpeg" });
  }));

  const services: [string, () => Promise<unknown>][] = [
    ["Saaras (speech to text)", withClip((audio) => transcribe(ctx, audio, "en-IN"))],
    ["Dictate", withClip((audio) => dictate(ctx, audio, "en-IN", []))],
    [
      "Sarvam 105B",
      () => askForJson(ctx, { name: "ping", schema: z.strictObject({ ok: z.boolean() }), system: "Reply with ok set to true.", user: "ping" }),
    ],
    ["Sarvam Translate", () => translateBack(ctx, "Hello.", "en-IN", "hi-IN")],
    ["Prism", () => askYesNo(ctx, { text: "Hello." }, { greeting: "Is this a greeting?" })],
  ];
  const results = await Promise.all(services.map(async ([name, work]) => ({ name, problem: noKey ?? (await problemWith(work)) })));

  const noDatabase = problems.get("SUPABASE_URL") ?? problems.get("SUPABASE_SECRET_KEY");
  const database =
    noDatabase ??
    (await checkDatabase((source.SUPABASE_URL ?? "").trim(), (source.SUPABASE_SECRET_KEY ?? "").trim()).catch(reason));
  return [...checks, { name: "Bulbul (text to speech)", problem: speech }, ...results, { name: "Supabase", problem: database }];
}
