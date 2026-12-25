import { Shell } from "@/components/shell";
import { LinkButton } from "@/components/ui";

export default function NotFound() {
  return (
    <Shell>
      <div className="mx-auto flex max-w-xl flex-col items-start gap-6">
        <h1 className="text-title font-bold">This page does not exist</h1>
        <p>The visit may have been deleted, or the address may be wrong.</p>
        <LinkButton href="/">Go to the start page</LinkButton>
      </div>
    </Shell>
  );
}
