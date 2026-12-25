"use client";

import { Button } from "../ui";

export function PrintButton() {
  return (
    <Button icon="print" size="large" onClick={() => window.print()}>
      Print
    </Button>
  );
}
