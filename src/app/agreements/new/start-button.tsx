"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui";

export function StartAgreementButton({ listingId, conversationId, label = "New agreement", variant = "secondary" }: { listingId?: string; conversationId?: string; label?: string; variant?: "secondary" | "primary" }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const start = async () => {
    setBusy(true);
    const res = await fetch("/api/agreements", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(conversationId ? { conversationId } : { listingId }),
    });
    const data = await res.json();
    if (!res.ok) {
      setBusy(false);
      return toast.error(data.error);
    }
    router.push(`/agreements/${data.id}`);
  };
  return (
    <Button variant={variant} size="sm" onClick={start} disabled={busy} className="shrink-0">
      {busy ? "Preparing…" : label}
    </Button>
  );
}
