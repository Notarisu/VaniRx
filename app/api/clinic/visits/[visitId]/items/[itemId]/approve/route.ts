import { z } from "zod";
import { approveItem, reopenItem } from "@/lib/prescriptions";
import { prescriptionView } from "@/lib/prescription-view";
import { rxFieldsSchema } from "@/lib/rx/types";
import { clinicRoute, readJson } from "@/lib/server/route";

type Params = { visitId: string; itemId: string };

const approvalSchema = z.strictObject({
  fields: rxFieldsSchema,
  override_reason: z.string().trim().min(5).max(300).nullable(),
});

export const POST = clinicRoute<Params>(async ({ request, db, params }) => {
  const { fields, override_reason } = await readJson(request, approvalSchema);
  await approveItem(db, params.visitId, params.itemId, fields, override_reason);
  return Response.json(await prescriptionView(db, params.visitId));
});

export const DELETE = clinicRoute<Params>(async ({ db, params }) => {
  await reopenItem(db, params.visitId, params.itemId);
  return Response.json(await prescriptionView(db, params.visitId));
});
