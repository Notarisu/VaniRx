import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ReadyScreen } from "@/components/clinic/ready-screen";
import { Shell } from "@/components/shell";
import { languageName } from "@/lib/languages";
import { openVisitPage } from "@/lib/server/page";
import { loadPrescriptions, loadVisit } from "@/lib/visits";

export const metadata: Metadata = { title: "Approved and ready" };

export default async function ReadyPage({ params }: PageProps<"/clinic/[visitId]/ready">) {
  const { visitId } = await params;
  const { patient, prescriptions } = await openVisitPage(visitId, async ({ db }) => ({
    patient: (await loadVisit(db, visitId)).patient,
    prescriptions: await loadPrescriptions(db, visitId),
  }));
  const approved = prescriptions.find((rx) => rx.status === "approved");
  if (!approved || prescriptions.some((rx) => rx.status === "draft")) redirect(`/clinic/${visitId}/prescribe`);
  return (
    <Shell>
      <ReadyScreen visitId={visitId} patientName={patient.name} languageName={languageName(patient.language)} version={approved.version} />
    </Shell>
  );
}
