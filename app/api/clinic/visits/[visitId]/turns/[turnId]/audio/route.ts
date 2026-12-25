import { clinicRoute, mp3Response } from "@/lib/server/route";
import { turnAudio } from "@/lib/talk/turns";

export const maxDuration = 60;

export const POST = clinicRoute<{ visitId: string; turnId: string }>(async ({ db, sarvam, params }) =>
  mp3Response(await turnAudio({ db, sarvam }, params.visitId, params.turnId)),
);
