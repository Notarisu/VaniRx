import { editItem, removeItem } from "@/lib/prescriptions";
import { prescriptionView } from "@/lib/prescription-view";
import { rxFieldsSchema } from "@/lib/rx/types";
import { clinicRoute, readJson } from "@/lib/server/route";

type Params = { visitId: string; itemId: string };

export const PATCH = clinicRoute<Params>(async ({ request, db, params }) => {
  await editItem(db, params.visitId, params.itemId, await readJson(request, rxFieldsSchema));
  return Response.json(await prescriptionView(db, params.visitId));
});

export const DELETE = clinicRoute<Params>(async ({ db, params }) => {
  await removeItem(db, params.visitId, params.itemId);
  return Response.json(await prescriptionView(db, params.visitId));
});
