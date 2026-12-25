import type { Metadata } from "next";
import { DemoWalkthrough } from "@/components/demo/demo-walkthrough";
import { Shell } from "@/components/shell";
import { loadDemo } from "@/lib/demo/load";
import { TEMPLATES } from "@/lib/templates";
import { en } from "@/lib/templates/en";

export const metadata: Metadata = { title: "Demo" };
export const dynamic = "force-static";

export default function DemoPage() {
  const run = loadDemo();
  const { forPatient: _forPatient, ...text } = (TEMPLATES[run.patient.language] ?? en).patient;
  return (
    <Shell>
      <DemoWalkthrough run={run} text={text} />
    </Shell>
  );
}
