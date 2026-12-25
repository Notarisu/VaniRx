import { clinicRoute } from "@/lib/server/route";
import { giveConsent } from "@/lib/talk/turns";

export const POST = clinicRoute<{ visitId: string }>(async ({ db, params }) => {
  await giveConsent(db, params.visitId);
  return Response.json({ ok: true });
});
