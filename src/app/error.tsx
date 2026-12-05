"use client";

import { RotateCcw, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui";

export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="container-page flex min-h-[60vh] flex-col items-center justify-center py-20 text-center">
      <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-red-50 text-red-600">
        <TriangleAlert className="h-7 w-7" />
      </span>
      <h1 className="mt-5 text-[26px] font-semibold tracking-[-0.02em]">Something went wrong</h1>
      <p className="mt-2 max-w-md text-[15px] text-ink-500">
        {error.message?.includes("MONGODB_URI") ? error.message : "We could not load this page. Please try again in a moment."}
      </p>
      <Button className="mt-7" onClick={reset}>
        <RotateCcw className="h-4 w-4" /> Try again
      </Button>
    </div>
  );
}
