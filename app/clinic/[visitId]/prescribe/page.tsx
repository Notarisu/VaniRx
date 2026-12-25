import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { PrescribeScreen } from "@/components/clinic/prescribe-screen";
import { Shell } from "@/components/shell";
import { bulbulSpeaks } from "@/lib/languages";
import { prescriptionView } from "@/lib/prescription-view";
import { readRecordedLanguage } from "@/lib/recordings";
import { openVisitPage } from "@/lib/server/page";
import { loadTurns, loadVisit } from "@/lib/visits";

export const metadata: Metadata = { title: "Prescribe" };

export default async function PrescribePage({ params }: PageProps<"/clinic/[visitId]/prescribe">) {
  const { visitId } = await params;
  const { visit, turns, view } = await openVisitPage(visitId, async ({ db }) => ({
    visit: await loadVisit(db, visitId),
    turns: await loadTurns(db, visitId),
    view: await prescriptionView(db, visitId),
  }));
  if (!view.prescription) redirect(`/clinic/${visitId}/ready`);
  const { doctor, patient } = visit;
  return (
    <Shell>
      <PrescribeScreen
        visitId={visitId}
        doctor={doctor}
        patient={patient}
        initialView={view}
        patientHasSpoken={turns.some((turn) => turn.speaker === "patient")}
        recorded={bulbulSpeaks(patient.language) ? null : readRecordedLanguage(patient.language)}
      />
    </Shell>
  );
}
