import { clinicRoute } from "@/lib/server/route";
import { deleteVisit } from "@/lib/visits";

export const DELETE = clinicRoute<{ visitId: string }>(async ({ db, params }) => {
  await deleteVisit(db, params.visitId);
  return Response.json({ ok: true });
});
