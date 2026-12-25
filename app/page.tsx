import { MedicineCard } from "@/components/patient/medicine-card";
import { Shell } from "@/components/shell";
import { LinkButton } from "@/components/ui";
import { APP_NAME, TAGLINE } from "@/lib/config";
import { AZITHROMYCIN, STORY } from "@/lib/demo/story";
import { explainLine } from "@/lib/explain";
import { ta } from "@/lib/templates/ta";

export default function LandingPage() {
  const { language } = STORY.patient;
  return (
    <Shell>
      <div className="grid items-center gap-12 py-8 sm:py-16 lg:grid-cols-[minmax(0,1fr)_420px] lg:gap-16">
        <div className="flex flex-col items-start gap-6">
          <h1 className="flex flex-col gap-2">
            <span className="text-section font-bold text-primary">{APP_NAME}</span>
            <span className="max-w-xl text-hero font-bold">{TAGLINE}</span>
          </h1>
          <p className="max-w-xl text-lead text-muted">
            Talk across languages, dictate a prescription, and let the patient hear every medicine explained in their own
            language.
          </p>
          <div className="flex w-full flex-col gap-4 sm:w-auto sm:flex-row">
            <LinkButton href="/demo" size="large">
              Try the demo
            </LinkButton>
            <LinkButton href="/clinic" size="large" variant="secondary" prefetch={false}>
              Open clinic
            </LinkButton>
          </div>
        </div>
        <figure className="flex flex-col gap-2">
          <figcaption className="text-small text-muted">Example of what a Tamil-speaking patient sees</figcaption>
          <MedicineCard
            fields={AZITHROMYCIN}
            explanation={explainLine(AZITHROMYCIN, language, null)}
            language={language}
            text={ta.patient}
            playback={null}
          />
        </figure>
      </div>
    </Shell>
  );
}
