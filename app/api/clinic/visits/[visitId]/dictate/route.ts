import { MAX_DICTATION_CLIPS } from "@/lib/config";
import { addDictation, type DictationEvent } from "@/lib/prescriptions";
import { clinicRoute, readClips, streamProgress } from "@/lib/server/route";

export const maxDuration = 120;

export const POST = clinicRoute<{ visitId: string }>(async ({ request, db, sarvam, params }) => {
  const { clips } = await readClips(request, MAX_DICTATION_CLIPS);
  return streamProgress<DictationEvent>((send) => addDictation({ db, sarvam }, params.visitId, clips, send));
});
