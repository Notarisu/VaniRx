import { addBlankItem } from "@/lib/prescriptions";
import { prescriptionView } from "@/lib/prescription-view";
import { clinicRoute } from "@/lib/server/route";

export const GET = clinicRoute<{ visitId: string }>(async ({ db, params }) =>
  Response.json(await prescriptionView(db, params.visitId)),
);

export const POST = clinicRoute<{ visitId: string }>(async ({ db, params }) => {
  await addBlankItem(db, params.visitId);
  return Response.json(await prescriptionView(db, params.visitId));
});
