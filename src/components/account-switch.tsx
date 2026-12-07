"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { ArrowLeftRight } from "lucide-react";
import { toast } from "sonner";
import { MODE_LABEL, type MemberMode } from "@/lib/account-mode";
import { Button, cn } from "./ui";

/** Switches account, then opens `next` (or the account's home). */
export function useSwitchAccount() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const run = async (to: MemberMode, next?: string) => {
    setBusy(true);
    try {
      const res = await fetch("/api/me/mode", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ mode: to }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not switch account.");
      toast.success(`You are in your ${MODE_LABEL[to].toLowerCase()} account`);
      router.push(next || data.home);
      router.refresh();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return { run, busy };
}

export function SwitchAccountButton({
  to,
  next,
  label,
  variant = "dark",
  size,
  className,
}: {
  to: MemberMode;
  next?: string;
  label?: string;
  variant?: "primary" | "secondary" | "dark" | "ghost";
  size?: "sm" | "md" | "lg";
  className?: string;
}) {
  const { run, busy } = useSwitchAccount();
  return (
    <Button type="button" variant={variant} size={size} className={className} disabled={busy} onClick={() => run(to, next)}>
      <ArrowLeftRight className="h-4 w-4" />
      {busy ? "Switching…" : (label ?? `Switch to ${MODE_LABEL[to].toLowerCase()} account`)}
    </Button>
  );
}

/** Shows the current account; the other segments switch. A number marks unread items there. */
export function AccountToggle({
  mode,
  modes,
  unread,
  onDone,
}: {
  mode: MemberMode;
  modes: MemberMode[];
  unread: Partial<Record<MemberMode, number>>;
  onDone?: () => void;
}) {
  const { run, busy } = useSwitchAccount();
  return (
    <div role="group" aria-label="Account" className={cn("grid gap-1 rounded-lg bg-ink-100 p-1", modes.length > 2 ? "grid-cols-3" : "grid-cols-2")}>
      {modes.map((m) => {
        const current = m === mode;
        const waiting = unread[m] ?? 0;
        return (
          <button
            key={m}
            type="button"
            aria-pressed={current}
            disabled={busy}
            onClick={() => {
              if (current) return;
              onDone?.();
              run(m);
            }}
            className={cn(
              "relative flex h-8 items-center justify-center rounded-md text-[13px] font-medium transition-colors",
              current ? "bg-white text-ink-900 shadow-sm" : "text-ink-600 hover:text-ink-900",
            )}
          >
            {MODE_LABEL[m]}
            {!current && waiting > 0 && (
              <span className="num ml-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-brand-700 px-1 text-[10px] font-semibold text-white" aria-label={`${waiting} new`}>
                {waiting > 9 ? "9+" : waiting}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
