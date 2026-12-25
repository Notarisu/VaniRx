import { makePatientAudio } from "@/lib/prescriptions";
import { clinicRoute } from "@/lib/server/route";

export const maxDuration = 120;

export const POST = clinicRoute<{ visitId: string }>(async ({ db, sarvam, params }) =>
  Response.json({ clips: await makePatientAudio({ db, sarvam }, params.visitId) }),
);
