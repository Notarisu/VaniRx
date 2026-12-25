import type { Metadata } from "next";
import { LinkProblem } from "@/components/patient/link-problem";
import { PatientScreen } from "@/components/patient/patient-screen";
import { Shell } from "@/components/shell";
import { bulbulSpeaks } from "@/lib/languages";
import { loadPatientLink } from "@/lib/server/patient-page";
import { TEMPLATES } from "@/lib/templates";
import { en } from "@/lib/templates/en";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Your medicines",
  robots: { index: false, follow: false, nocache: true },
  referrer: "no-referrer",
};

export default async function PatientPage({ params }: PageProps<"/p/[token]">) {
  const { token } = await params;
  const result = await loadPatientLink(token);
  if (result.state !== "ready") return <LinkProblem state={result.state} />;
  const { doctor, patient, reviewed, lines, advice } = result.view;
  const templates = TEMPLATES[patient.language];
  const { forPatient: _forPatient, ...text } = (templates ?? en).patient;
  return (
    <Shell>
      <PatientScreen
        token={token}
        heading={(templates ?? en).patient.forPatient(patient.name)}
        language={templates ? patient.language : "en-IN"}
        contentLanguage={patient.language}
        text={text}
        reviewed={reviewed}
        lines={lines}
        advice={
          advice && {
            text: advice.text,
            hasAudio: bulbulSpeaks(patient.language),
            language: advice.text === advice.original ? doctor.language : patient.language,
          }
        }
      />
    </Shell>
  );
}
