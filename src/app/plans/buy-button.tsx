"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Button, ButtonLink } from "@/components/ui";
import type { PlanKey } from "@/lib/constants";

export function BuyButton({ plan, signedIn, active, mode }: { plan: PlanKey; signedIn: boolean; active: boolean; mode: "demo" | "live" | "off" }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  if (!signedIn) {
    return (
      <ButtonLink href="/login?next=/plans" size="lg" className="w-full">
        Log in to subscribe
      </ButtonLink>
    );
  }
  const buy = async () => {
    setBusy(true);
    const res = await fetch("/api/subscriptions", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ plan }) });
    const d = await res.json();
    setBusy(false);
    if (!res.ok) return toast.error(d.error);
    toast.success(d.demo ? "Plan activated (demo payment)" : "Plan activated");
    router.refresh();
  };
  return (
    <Button size="lg" className="w-full" onClick={buy} disabled={busy || mode === "off"} variant={active ? "secondary" : "primary"}>
      {mode === "off" ? "Coming soon" : busy ? "Processing…" : active ? "Extend 30 days" : "Subscribe"}
    </Button>
  );
}
