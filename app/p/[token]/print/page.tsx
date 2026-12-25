import type { Metadata } from "next";
import { LinkProblem } from "@/components/patient/link-problem";
import { PrintButton } from "@/components/patient/print-button";
import { Logo } from "@/components/shell";
import { InLanguage, LinkButton } from "@/components/ui";
import { PROTOTYPE_NOTICE } from "@/lib/config";
import { loadPatientLink } from "@/lib/server/patient-page";
import { en } from "@/lib/templates/en";
import { buildInstruction } from "@/lib/templates/line";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Print prescription",
  robots: { index: false, follow: false, nocache: true },
  referrer: "no-referrer",
};

const printDate = (iso: string) =>
  new Intl.DateTimeFormat("en-IN", { dateStyle: "long", timeZone: "Asia/Kolkata" }).format(new Date(iso));

export default async function PrintPage({ params }: PageProps<"/p/[token]/print">) {
  const { token } = await params;
  const result = await loadPatientLink(token);
  if (result.state !== "ready") return <LinkProblem state={result.state} />;
  const { doctor, patient, approvedAt, version, reviewed, lines, advice } = result.view;
  return (
    <div className="mx-auto flex max-w-[210mm] flex-col gap-6 p-4 sm:p-8 print:max-w-none print:p-0">
      <div className="no-print flex flex-wrap items-center justify-between gap-2">
        <LinkButton href={`/p/${token}`} variant="secondary" size="large" prefetch={false}>
          Back to the medicines
        </LinkButton>
        <PrintButton />
      </div>

      <p className="rounded-button border-2 border-ink px-4 py-1 text-center font-semibold">{PROTOTYPE_NOTICE}</p>

      <header className="flex flex-wrap items-start justify-between gap-4 border-b-2 border-ink pb-4">
        <div>
          <h1 className="text-section font-bold">{doctor.name}</h1>
          <p>Registration number: {doctor.registration_number}</p>
        </div>
        <Logo />
      </header>

      <dl className="flex flex-wrap gap-x-8 gap-y-2">
        <div>
          <dt className="text-label font-semibold text-muted">Patient</dt>
          <dd className="font-semibold">
            {patient.name}
            {patient.age === null ? "" : `, ${patient.age} years`}
          </dd>
        </div>
        <div>
          <dt className="text-label font-semibold text-muted">Date</dt>
          <dd>{printDate(approvedAt)}</dd>
        </div>
        {version > 1 && (
          <div>
            <dt className="text-label font-semibold text-muted">Version</dt>
            <dd>{version}</dd>
          </div>
        )}
      </dl>

      <ol className="flex flex-col divide-y divide-line border-y border-line">
        {lines.map(({ id, fields, explanation }, index) => (
          <li key={id} className="flex break-inside-avoid flex-col gap-1 py-4">
            <h2 className="text-card font-semibold">
              {index + 1}. {fields.medicine_generic}
              {fields.brand ? ` (${fields.brand})` : ""} {fields.strength}, {fields.form}
            </h2>
            {explanation.kind === "original" ? (
              <>
                <p className="break-words">{explanation.text}</p>
                <p className="text-small font-semibold">Please ask your doctor or pharmacist.</p>
              </>
            ) : (
              <>
                <p>{buildInstruction(fields, en)}</p>
                {patient.language !== "en-IN" && (
                  <InLanguage as="p" code={patient.language} className="text-lead">
                    {explanation.text}
                  </InLanguage>
                )}
              </>
            )}
          </li>
        ))}
      </ol>

      {advice && (
        <section className="break-inside-avoid">
          <h2 className="text-card font-semibold">General advice</h2>
          <InLanguage as="p" code={doctor.language}>
            {advice.original}
          </InLanguage>
          {advice.text !== advice.original && (
            <InLanguage as="p" code={patient.language} className="text-lead">
              {advice.text}
            </InLanguage>
          )}
        </section>
      )}

      {!reviewed && <p className="text-small">Draft wording. The translated text has not been checked by a fluent speaker.</p>}

      <div className="mt-16 flex break-inside-avoid justify-end">
        <div className="w-64 border-t border-ink pt-1 text-center text-small">
          Signature of {doctor.name}
        </div>
      </div>
    </div>
  );
}
