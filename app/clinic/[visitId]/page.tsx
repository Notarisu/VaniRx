import type { Metadata } from "next";
import { TalkScreen } from "@/components/clinic/talk-screen";
import { Shell } from "@/components/shell";
import { openVisitPage } from "@/lib/server/page";
import { PHRASEBOOK } from "@/lib/talk/phrasebook";
import { TEMPLATES } from "@/lib/templates";
import { loadTurns, loadVisit } from "@/lib/visits";

export const metadata: Metadata = { title: "Talk" };

export default async function TalkPage({ params }: PageProps<"/clinic/[visitId]">) {
  const { visitId } = await params;
  const { visit, turns } = await openVisitPage(visitId, async ({ db }) => ({
    visit: await loadVisit(db, visitId),
    turns: await loadTurns(db, visitId),
  }));
  const { doctor, patient, encounter } = visit;
  const phrases = PHRASEBOOK[patient.language] ? (PHRASEBOOK[doctor.language] ?? []) : [];
  return (
    <Shell>
      <TalkScreen
        visitId={visitId}
        doctor={doctor}
        patient={patient}
        initialTurns={turns}
        hasConsent={encounter.consent_at !== null}
        consentText={TEMPLATES[patient.language]?.patient.consent ?? null}
        phrases={phrases}
        phrasesReviewed={PHRASEBOOK[patient.language]?.every((phrase) => phrase.reviewed) ?? false}
      />
    </Shell>
  );
}
