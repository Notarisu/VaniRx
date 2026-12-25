import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { LiveEnv } from "@/lib/env";

export type Database = SupabaseClient;

export const AUDIO_BUCKET = "patient-audio";

export function connect(env: Pick<LiveEnv, "supabaseUrl" | "supabaseSecretKey">): Database {
  return createClient(env.supabaseUrl, env.supabaseSecretKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export class DatabaseError extends Error {
  constructor(readonly reason: string) {
    super("The database could not finish this. Try again.");
    this.name = "DatabaseError";
  }
}

/** Rows come back untyped, so the caller names the shape it selected. */
export function unwrap<T>(result: { data: unknown; error: { message: string } | null }): T {
  if (result.error) throw new DatabaseError(result.error.message);
  return result.data as T;
}
