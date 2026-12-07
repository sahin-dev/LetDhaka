"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { AreaPicker } from "@/components/area-picker";
import { FeeEditor } from "@/components/fee-editor";
import { Button } from "@/components/ui";
import type { AgentFee } from "@/lib/fees";

function useSend() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const send = async (url: string, method: "POST" | "PATCH", body: unknown, done: string) => {
    setBusy(true);
    const res = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) {
      toast.error(data.error || "Could not save.");
      return false;
    }
    toast.success(done);
    router.refresh();
    return true;
  };
  return { send, busy };
}

export function ProfileForm({ initial, maxPercent }: { initial: { about: string; officeAddress: string; workingHours: string; defaultFee: AgentFee }; maxPercent: number }) {
  const [f, setF] = useState(initial);
  const { send, busy } = useSend();
  return (
    <form
      className="card space-y-5 p-5 sm:p-6"
      onSubmit={(e) => {
        e.preventDefault();
        send("/api/agent/profile", "PATCH", f, "Profile saved");
      }}
    >
      <label className="block">
        <span className="label">About your work</span>
        <textarea className="input" rows={4} maxLength={1000} value={f.about} onChange={(e) => setF({ ...f, about: e.target.value })} />
      </label>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block">
          <span className="label">Office address</span>
          <input className="input" maxLength={200} value={f.officeAddress} onChange={(e) => setF({ ...f, officeAddress: e.target.value })} />
        </label>
        <label className="block">
          <span className="label">Working hours</span>
          <input className="input" maxLength={80} placeholder="e.g. Sat–Thu, 10 am to 8 pm" value={f.workingHours} onChange={(e) => setF({ ...f, workingHours: e.target.value })} />
        </label>
      </div>
      <div>
        <div className="mb-2 text-sm font-semibold text-ink-900">Usual charge</div>
        <FeeEditor value={f.defaultFee} onChange={(defaultFee) => setF({ ...f, defaultFee })} maxPercent={maxPercent} />
        <p className="mt-2 text-xs text-ink-500">Used as the starting value for new listings. Existing listings keep theirs.</p>
      </div>
      <Button type="submit" variant="dark" disabled={busy}>
        {busy ? "Saving…" : "Save"}
      </Button>
    </form>
  );
}

export function AreaRequestForm({ current }: { current: string[] }) {
  const [areas, setAreas] = useState<string[]>([]);
  const [note, setNote] = useState("");
  const { send, busy } = useSend();
  return (
    <form
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        if (await send("/api/agent/area-requests", "POST", { areas, note }, "Request sent for review")) {
          setAreas([]);
          setNote("");
        }
      }}
    >
      <AreaPicker value={areas} onChange={setAreas} max={10} exclude={current} />
      <label className="block">
        <span className="label">Why these areas? (optional)</span>
        <textarea className="input" rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
      </label>
      <Button type="submit" variant="secondary" disabled={busy || !areas.length}>
        Ask for these areas
      </Button>
    </form>
  );
}
