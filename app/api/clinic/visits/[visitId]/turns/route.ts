import { z } from "zod";
import { MAX_TALK_CLIPS } from "@/lib/config";
import { clinicRoute, readClips, streamProgress } from "@/lib/server/route";
import { addTurn, type TurnEvent } from "@/lib/talk/turns";

export const maxDuration = 120;

export const POST = clinicRoute<{ visitId: string }>(async ({ request, db, sarvam, params }) => {
  const { form, clips } = await readClips(request, MAX_TALK_CLIPS);
  const speaker = z.enum(["doctor", "patient"]).parse(form.get("speaker"));
  return streamProgress<TurnEvent>((send) => addTurn({ db, sarvam }, params.visitId, speaker, clips, send));
});
