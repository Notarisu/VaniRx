import { cache } from "react";
import { openPatientLink, type PatientLinkResult } from "@/lib/patient-view";
import { openLive } from "@/lib/server/context";

export const loadPatientLink = cache(async (token: string): Promise<PatientLinkResult | { state: "offline" }> => {
  try {
    return await openPatientLink(openLive().db, token);
  } catch {
    return { state: "offline" };
  }
});
