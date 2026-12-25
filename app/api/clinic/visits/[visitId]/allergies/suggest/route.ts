import { clinicRoute } from "@/lib/server/route";
import { allergySuggestions } from "@/lib/talk/turns";

export const maxDuration = 60;

export const POST = clinicRoute<{ visitId: string }>(async ({ db, sarvam, params }) =>
  Response.json({ suggestions: await allergySuggestions({ db, sarvam }, params.visitId) }),
);
