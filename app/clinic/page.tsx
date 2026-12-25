import type { Metadata } from "next";
import { AccessForm } from "@/components/clinic/access-form";
import { NewVisitForm } from "@/components/clinic/new-visit-form";
import { RecentVisits } from "@/components/clinic/recent-visits";
import { SignOutButton } from "@/components/clinic/sign-out-button";
import { Shell } from "@/components/shell";
import { Card, LinkButton, Notice } from "@/components/ui";
import { DOCTOR_LANGUAGES } from "@/lib/config";
import { envProblems } from "@/lib/env";
import { SPECIALTIES } from "@/lib/rx/medicines";
import { openLive } from "@/lib/server/context";
import { isSignedIn } from "@/lib/server/page";
import { lastDoctor, patientLanguages, recentVisits } from "@/lib/visits";

export const metadata: Metadata = { title: "Clinic" };
export const dynamic = "force-dynamic";

export default async function ClinicPage() {
  const problems = envProblems();
  if (problems.length > 0) {
    return (
      <Shell>
        <div className="mx-auto flex max-w-xl flex-col gap-6">
          <h1 className="text-title font-bold">The clinic is not set up yet</h1>
          <Notice tone="warning" title="These settings need attention">
            <ul className="mt-1 list-disc pl-6">
              {problems.map(({ name, problem }) => (
                <li key={name} className="break-words">
                  <code className="font-sans font-semibold">{name}</code> {problem}
                </li>
              ))}
            </ul>
          </Notice>
          <div>
            <LinkButton href="/demo">Try the demo</LinkButton>
          </div>
        </div>
      </Shell>
    );
  }

  const live = openLive();
  if (!(await isSignedIn(live))) {
    return (
      <Shell>
        <div className="mx-auto flex max-w-md flex-col gap-6">
          <h1 className="text-title font-bold">Open clinic</h1>
          <Card>
            <AccessForm />
          </Card>
        </div>
      </Shell>
    );
  }

  let doctor;
  let visits;
  try {
    [doctor, visits] = await Promise.all([lastDoctor(live.db), recentVisits(live.db)]);
  } catch {
    return (
      <Shell actions={<SignOutButton />}>
        <div className="mx-auto flex max-w-xl flex-col gap-6">
          <h1 className="text-title font-bold">The database did not answer</h1>
          <Notice tone="error" title="Clinic data could not be loaded">
            Check that the Supabase project is running and that its tables have been created, then reload this page.
          </Notice>
        </div>
      </Shell>
    );
  }

  return (
    <Shell actions={<SignOutButton />}>
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_360px] lg:gap-12">
        <div className="flex flex-col gap-6">
          <h1 className="text-title font-bold">New visit</h1>
          <NewVisitForm
            doctor={doctor}
            specialties={SPECIALTIES}
            doctorLanguages={DOCTOR_LANGUAGES}
            patientLanguages={patientLanguages()}
          />
        </div>
        <RecentVisits visits={visits} />
      </div>
    </Shell>
  );
}
