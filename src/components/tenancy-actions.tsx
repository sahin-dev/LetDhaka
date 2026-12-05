"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Modal } from "./modal";
import { Button } from "./ui";

type Props = {
  id: string;
  role: "tenant" | "landlord";
  status: "active" | "notice" | "ended";
  noticeBy: "tenant" | "landlord" | null;
  earliestMoveOut: string; // YYYY-MM-DD, today + notice period
  canEnd: boolean; // move-out date (or end of term) has arrived
  noticeMonths: number;
  compact?: boolean;
};

async function post(id: string, body: unknown) {
  const res = await fetch(`/api/tenancies/${id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error);
  return data;
}

const fmt = (ymd: string) => new Date(`${ymd}T06:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });

export function TenancyActions(p: Props) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const run = async (body: unknown, ok: string) => {
    setBusy(true);
    try {
      await post(p.id, body);
      toast.success(ok);
      setOpen(false);
      router.refresh();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (p.status === "ended") return null;
  const size = p.compact ? "sm" : "md";
  return (
    <div className="flex flex-wrap gap-2">
      {p.status === "active" && (
        <Button variant="secondary" size={size} onClick={() => setOpen(true)}>
          {p.role === "tenant" ? "Give notice to move out" : "Give notice to the tenant"}
        </Button>
      )}
      {p.status === "notice" && p.noticeBy === p.role && !p.canEnd && (
        <Button variant="ghost" size={size} disabled={busy} onClick={() => confirm("Withdraw your notice? The tenancy will continue as before.") && run({ action: "withdraw_notice" }, "Notice withdrawn")}>
          Withdraw notice
        </Button>
      )}
      {p.canEnd && (
        <Button size={size} disabled={busy} onClick={() => confirm("Confirm that the tenant has moved out and handed back the keys?") && run({ action: "end" }, "Tenancy ended")}>
          Confirm move-out
        </Button>
      )}
      {open && <NoticeDialog {...p} busy={busy} onClose={() => setOpen(false)} onSubmit={(b) => run({ action: "give_notice", ...b }, "Notice sent")} />}
    </div>
  );
}

function NoticeDialog(p: Props & { busy: boolean; onClose: () => void; onSubmit: (b: { moveOutDate: string; reason: string; acceptShort: boolean }) => void }) {
  const [date, setDate] = useState(p.earliestMoveOut);
  const [reason, setReason] = useState("");
  const [acceptShort, setAcceptShort] = useState(false);
  const [today] = useState(() => new Date(Date.now() + 6 * 3_600_000).toISOString().slice(0, 10));
  const short = date < p.earliestMoveOut;
  const other = p.role === "tenant" ? "owner" : "tenant";

  return (
    <Modal title={p.role === "tenant" ? "Give notice to move out" : "Give notice to the tenant"} onClose={p.onClose}>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          p.onSubmit({ moveOutDate: date, reason, acceptShort });
        }}
      >
        <p className="text-sm leading-relaxed text-ink-600">
          Your agreement has a notice period of {p.noticeMonths} {p.noticeMonths === 1 ? "month" : "months"}, so the earliest move-out date is{" "}
          <b className="font-medium text-ink-900">{fmt(p.earliestMoveOut)}</b>. The {other} is told straight away, and this notice counts as written notice under the agreement.
        </p>
        <label className="block">
          <span className="label">Move-out date</span>
          <input type="date" className="input" min={today} value={date} onChange={(e) => setDate(e.target.value)} required />
        </label>
        {short && (
          <label className="flex items-start gap-3 rounded-lg border border-amber-200 bg-amber-50/70 p-3 text-sm text-amber-950">
            <input type="checkbox" className="mt-0.5 h-4 w-4 accent-amber-700" checked={acceptShort} onChange={(e) => setAcceptShort(e.target.checked)} />
            <span>This is shorter than the agreed notice. I understand the {other} may ask for rent for the difference or keep part of the deposit.</span>
          </label>
        )}
        <label className="block">
          <span className="label">Reason (optional)</span>
          <textarea className="input" rows={3} maxLength={500} placeholder={p.role === "tenant" ? "e.g. Moving closer to work" : "e.g. The flat is needed for family use"} value={reason} onChange={(e) => setReason(e.target.value)} />
        </label>
        <Button type="submit" className="w-full" disabled={p.busy || !date || (short && !acceptShort)}>
          {p.busy ? "Sending…" : "Send notice"}
        </Button>
      </form>
    </Modal>
  );
}
