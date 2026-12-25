"use client";

import { Shell } from "@/components/shell";
import { Button } from "@/components/ui";

export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <Shell>
      <div className="mx-auto flex max-w-xl flex-col items-start gap-6">
        <h1 className="text-title font-bold">Something went wrong</h1>
        <p>Nothing was sent to the patient. Try again, or go back to the clinic page.</p>
        <Button onClick={reset}>Try again</Button>
      </div>
    </Shell>
  );
}
