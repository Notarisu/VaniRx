import { z } from "zod";
import { confirmAllergies } from "@/lib/prescriptions";
import { prescriptionView } from "@/lib/prescription-view";
import { clinicRoute, readJson } from "@/lib/server/route";

const allergiesSchema = z.strictObject({ labels: z.array(z.string().trim().min(1).max(80)).max(20) });

export const PUT = clinicRoute<{ visitId: string }>(async ({ request, db, params }) => {
  const { labels } = await readJson(request, allergiesSchema);
  await confirmAllergies(db, params.visitId, labels);
  return Response.json(await prescriptionView(db, params.visitId));
});
