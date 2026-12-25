import { z } from "zod";
import { saveAdvice } from "@/lib/prescriptions";
import { prescriptionView } from "@/lib/prescription-view";
import { clinicRoute, readJson } from "@/lib/server/route";

export const maxDuration = 120;

export const PUT = clinicRoute<{ visitId: string }>(async ({ request, db, sarvam, params }) => {
  const { text } = await readJson(request, z.strictObject({ text: z.string().trim().max(600) }));
  await saveAdvice({ db, sarvam }, params.visitId, text);
  return Response.json(await prescriptionView(db, params.visitId));
});
