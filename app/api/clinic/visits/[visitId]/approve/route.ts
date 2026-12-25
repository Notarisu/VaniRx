import { approvePrescription } from "@/lib/prescriptions";
import { clinicRoute } from "@/lib/server/route";

export const POST = clinicRoute<{ visitId: string }>(async ({ db, params }) =>
  Response.json(await approvePrescription(db, params.visitId)),
);
