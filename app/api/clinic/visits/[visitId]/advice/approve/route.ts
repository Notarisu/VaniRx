import { approveAdvice } from "@/lib/prescriptions";
import { prescriptionView } from "@/lib/prescription-view";
import { clinicRoute } from "@/lib/server/route";

export const POST = clinicRoute<{ visitId: string }>(async ({ db, params }) => {
  await approveAdvice(db, params.visitId);
  return Response.json(await prescriptionView(db, params.visitId));
});
