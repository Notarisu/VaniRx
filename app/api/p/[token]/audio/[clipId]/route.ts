import { patientClip } from "@/lib/patient-view";
import { openLive, UserError } from "@/lib/server/context";
import { errorResponse, mp3Response } from "@/lib/server/route";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ token: string; clipId: string }> },
): Promise<Response> {
  try {
    const { token, clipId } = await params;
    const clip = await patientClip(openLive().db, token, clipId);
    if (!clip) throw new UserError(404, "This audio is not available.");
    return mp3Response(clip);
  } catch (error) {
    return errorResponse(error);
  }
}
