"use client";

import { useRouter } from "next/navigation";
import { Button } from "../ui";
import { callApi } from "../api";

export function SignOutButton() {
  const router = useRouter();
  return (
    <Button
      variant="quiet"
      onClick={async () => {
        await callApi("DELETE", "/api/session").catch(() => undefined);
        router.push("/");
      }}
    >
      Sign out
    </Button>
  );
}
