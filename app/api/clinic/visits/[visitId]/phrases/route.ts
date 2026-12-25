import { z } from "zod";
import { clinicRoute, readJson } from "@/lib/server/route";
import { askPhrase } from "@/lib/talk/turns";

export const POST = clinicRoute<{ visitId: string }>(async ({ request, db, params }) => {
  const { phraseId } = await readJson(request, z.strictObject({ phraseId: z.string().max(20) }));
  return Response.json({ turn: await askPhrase(db, params.visitId, phraseId) });
});
