"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui";
import { LEAD_STATUS, type LeadStatus } from "@/lib/constants";

export type Lead = { id: string; tenant: string; home: string; details: string; status: LeadStatus; note: string; when: string; unread: number };

/** One enquiry in the pipeline, with its stage and a note only the agent sees. */
export function LeadCard({ lead }: { lead: Lead }) {
  const router = useRouter();
  const [note, setNote] = useState(lead.note);
  const [busy, setBusy] = useState(false);

  const save = async (body: { status?: LeadStatus; note?: string }, done: string) => {
    setBusy(true);
    const res = await fetch(`/api/conversations/${lead.id}/status`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return toast.error(data.error || "Could not save.");
    toast.success(done);
    router.refresh();
  };

  return (
    <li className="p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <Link href={`/messages/${lead.id}`} className="font-medium text-ink-900 hover:underline">
            {lead.tenant}
          </Link>
          {lead.unread > 0 && <span className="num ml-2 rounded-full bg-brand-700 px-1.5 text-[11px] font-semibold text-white">{lead.unread} new</span>}
          <div className="truncate text-[13px] text-ink-600">{lead.home}</div>
          <div className="text-[13px] text-ink-500">
            {lead.details ? `${lead.details} · ` : ""}
            {lead.when}
          </div>
        </div>
        <select className="input w-44" aria-label={`Stage for ${lead.tenant}`} value={lead.status} disabled={busy} onChange={(e) => save({ status: e.target.value as LeadStatus }, "Stage updated")}>
          {(Object.keys(LEAD_STATUS) as LeadStatus[]).map((k) => (
            <option key={k} value={k}>
              {LEAD_STATUS[k]}
            </option>
          ))}
        </select>
      </div>
      <div className="mt-3 flex gap-2">
        <input className="input" aria-label={`Private note about ${lead.tenant}`} placeholder="Private note" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
        <Button type="button" variant="secondary" size="sm" disabled={busy || note.trim() === lead.note} onClick={() => save({ note }, "Note saved")}>
          Save
        </Button>
      </div>
    </li>
  );
}
