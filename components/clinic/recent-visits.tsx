"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import type { VisitSummary } from "@/lib/visits";
import { languageLabel, StatusLabel } from "../ui";
import { DeleteVisit } from "./delete-visit";

const STAGES = {
  talk: { tone: "info", label: "In progress" },
  approved: { tone: "success", label: "Approved" },
  changing: { tone: "warning", label: "Being changed" },
} as const;

export function RecentVisits({ visits }: { visits: VisitSummary[] }) {
  const router = useRouter();
  return (
    <section aria-labelledby="recent-heading" className="flex flex-col gap-4">
      <h2 id="recent-heading" className="text-section font-semibold">
        Recent visits
      </h2>
      {visits.length === 0 ? (
        <p className="text-muted">Visits you start will be listed here.</p>
      ) : (
        <ul className="flex flex-col divide-y divide-line rounded-card border border-line">
          {visits.map(({ id, patientName, patientLanguage, stage }) => (
            <li key={id} className="flex flex-col gap-1 p-4">
              <Link
                href={stage === "approved" ? `/clinic/${id}/ready` : stage === "changing" ? `/clinic/${id}/prescribe` : `/clinic/${id}`}
                className="flex min-h-11 items-center justify-between gap-2 rounded-button text-primary underline-offset-4 hover:underline"
              >
                <span className="min-w-0 truncate font-semibold">{patientName}</span>
                <span className="text-small text-muted">{languageLabel(patientLanguage)}</span>
              </Link>
              <div className="flex items-center justify-between gap-2">
                <StatusLabel tone={STAGES[stage].tone}>{STAGES[stage].label}</StatusLabel>
                <DeleteVisit visitId={id} patientName={patientName} onDeleted={() => router.refresh()} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
