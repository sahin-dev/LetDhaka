"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Check, X } from "lucide-react";
import { toast } from "sonner";
import { SlotPicker, useSlots } from "@/components/booking";
import { Modal } from "@/components/modal";
import { Button, cn } from "@/components/ui";
import { WEEKDAYS } from "@/lib/constants";
import type { ViewingSettings } from "@/lib/schedule";

type Action = "confirm" | "decline" | "propose" | "accept" | "cancel" | "complete";

export type ViewingCardActions = {
  id: string;
  listingId: string;
  role: "tenant" | "landlord";
  status: string;
  waitingOn: "tenant" | "landlord";
  started: boolean;
};

export function ViewingActions(v: ViewingCardActions) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [proposing, setProposing] = useState(false);

  const act = async (action: Action, extra: Record<string, unknown> = {}) => {
    setBusy(true);
    const res = await fetch(`/api/viewings/${v.id}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, ...extra }),
    });
    const d = await res.json();
    setBusy(false);
    if (!res.ok) return toast.error(d.error);
    toast.success(
      { confirm: "Viewing confirmed", decline: "Request declined", propose: "New time sent", accept: "Viewing confirmed", cancel: "Viewing cancelled", complete: "Marked as done" }[action],
    );
    setProposing(false);
    router.refresh();
  };

  const myTurn = v.status === "requested" && v.waitingOn === v.role;
  const open = v.status === "requested" || v.status === "confirmed";

  return (
    <div className="flex flex-wrap gap-2">
      {myTurn && v.role === "landlord" && (
        <>
          <Button size="sm" onClick={() => act("confirm")} disabled={busy}>
            <Check className="h-4 w-4" /> Confirm
          </Button>
          <Button size="sm" variant="secondary" onClick={() => setProposing(true)} disabled={busy}>
            Suggest another time
          </Button>
          <Button size="sm" variant="ghost" onClick={() => act("decline")} disabled={busy}>
            Decline
          </Button>
        </>
      )}
      {myTurn && v.role === "tenant" && (
        <Button size="sm" onClick={() => act("accept")} disabled={busy}>
          <Check className="h-4 w-4" /> Accept new time
        </Button>
      )}
      {v.role === "landlord" && v.status === "confirmed" && !myTurn && (
        <Button size="sm" variant="secondary" onClick={() => setProposing(true)} disabled={busy}>
          Reschedule
        </Button>
      )}
      {v.role === "landlord" && ((v.status === "confirmed" && v.started) || v.status === "ended") && (
        <Button size="sm" variant="secondary" onClick={() => act("complete")} disabled={busy}>
          Mark as done
        </Button>
      )}
      {open && (
        <Button
          size="sm"
          variant="ghost"
          onClick={() => confirm("Cancel this viewing? The other person will be told.") && act("cancel")}
          disabled={busy}
        >
          <X className="h-4 w-4" /> Cancel
        </Button>
      )}
      {proposing && <ProposeModal listingId={v.listingId} busy={busy} onClose={() => setProposing(false)} onSubmit={(startsAt, reply) => act("propose", { startsAt, reply })} />}
    </div>
  );
}

function ProposeModal({ listingId, busy, onClose, onSubmit }: { listingId: string; busy: boolean; onClose: () => void; onSubmit: (startsAt: string, reply: string) => void }) {
  const { data, error } = useSlots(listingId);
  const [slot, setSlot] = useState<string | null>(null);
  const [reply, setReply] = useState("");
  return (
    <Modal title="Suggest another time" onClose={onClose}>
      {error ? (
        <p className="text-sm text-red-700">{error}</p>
      ) : !data ? (
        <p className="text-sm text-ink-500">Loading free times…</p>
      ) : (
        <div className="space-y-4">
          <SlotPicker days={data.days} value={slot} onChange={setSlot} />
          <input className="input" maxLength={500} placeholder="Message (optional), e.g. Friday works better for me" value={reply} onChange={(e) => setReply(e.target.value)} />
          <p className="text-xs text-ink-500">The tenant has to accept the new time before it is confirmed.</p>
          <Button className="w-full" disabled={!slot || busy} onClick={() => slot && onSubmit(slot, reply)}>
            Send new time
          </Button>
        </div>
      )}
    </Modal>
  );
}

/** Owner's weekly viewing hours for one listing. */
export function ViewingSettingsForm({ listingId, initial }: { listingId: string; initial: ViewingSettings }) {
  const router = useRouter();
  const [s, setS] = useState(initial);
  const [busy, setBusy] = useState(false);
  const dirty = JSON.stringify(s) !== JSON.stringify(initial);

  const save = async () => {
    setBusy(true);
    const res = await fetch(`/api/listings/${listingId}/viewing-settings`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(s),
    });
    const d = await res.json();
    setBusy(false);
    if (!res.ok) return toast.error(d.error);
    toast.success("Viewing hours saved");
    router.refresh();
  };

  const toggleDay = (d: number) => setS((x) => ({ ...x, days: x.days.includes(d) ? x.days.filter((y) => y !== d) : [...x.days, d].sort() }));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Days">
        {WEEKDAYS.map((d, i) => (
          <button key={d} type="button" onClick={() => toggleDay(i)} className={cn("chip px-3 py-1.5 text-xs")} data-active={s.days.includes(i)} aria-pressed={s.days.includes(i)}>
            {d}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-2">
        <label className="text-xs text-ink-500">
          From
          <input type="time" className="input mt-1 h-10" value={s.from} onChange={(e) => setS({ ...s, from: e.target.value })} />
        </label>
        <label className="text-xs text-ink-500">
          To
          <input type="time" className="input mt-1 h-10" value={s.to} onChange={(e) => setS({ ...s, to: e.target.value })} />
        </label>
        <label className="col-span-2 text-xs text-ink-500">
          Slot length
          <select className="input mt-1 h-10" value={s.slotMinutes} onChange={(e) => setS({ ...s, slotMinutes: Number(e.target.value) })}>
            {[15, 30, 45, 60].map((m) => (
              <option key={m} value={m}>
                {m} min
              </option>
            ))}
          </select>
        </label>
      </div>
      <Button size="sm" onClick={save} disabled={!dirty || busy}>
        {busy ? "Saving…" : "Save hours"}
      </Button>
    </div>
  );
}
