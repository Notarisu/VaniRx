import { connect, type Database, unwrap } from "@/lib/db/client";
import { liveEnv, type LiveEnv } from "@/lib/env";
import type { SarvamContext } from "@/lib/sarvam/http";

export class UserError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "UserError";
  }
}

export interface Live {
  env: LiveEnv;
  db: Database;
  sarvam: SarvamContext;
}

export function openLive(): Live {
  const env = liveEnv();
  const db = connect(env);
  return {
    env,
    db,
    sarvam: {
      apiKey: env.sarvamApiKey,
      beforeCall: async (service) => {
        const allowed = unwrap<boolean>(
          await db.rpc("claim_api_call", { p_service: service, p_limit: env.dailyCallLimit }),
        );
        if (!allowed) {
          throw new UserError(429, "Today's limit for live calls has been reached. It resets at midnight, India time.");
        }
      },
    },
  };
}
