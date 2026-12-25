import { discardRevision, startRevision } from "@/lib/prescriptions";
import { clinicRoute } from "@/lib/server/route";

export const POST = clinicRoute<{ visitId: string }>(async ({ db, params }) => {
  await startRevision(db, params.visitId);
  return Response.json({ ok: true });
});

export const DELETE = clinicRoute<{ visitId: string }>(async ({ db, params }) => {
  await discardRevision(db, params.visitId);
  return Response.json({ ok: true });
});
