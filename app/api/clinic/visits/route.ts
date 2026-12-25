import { clinicRoute, readJson } from "@/lib/server/route";
import { createVisit, newVisitSchema } from "@/lib/visits";

export const POST = clinicRoute(async ({ request, db }) => {
  const id = await createVisit(db, await readJson(request, newVisitSchema));
  return Response.json({ id });
});
