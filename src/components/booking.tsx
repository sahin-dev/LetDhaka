"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { CalendarCheck } from "lucide-react";
import { toast } from "sonner";
import type { SlotDay } from "@/lib/schedule";
import { Modal } from "./modal";
import { Button, Skeleton, cn } from "./ui";

type SlotsResponse = { slotMinutes: number; days: SlotDay[] };

export function useSlots(listingId: string) {
  const [data, setData] = useState<SlotsResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    fetch(`/api/listings/${listingId}/slots`)
      .then(async (r) => {
        const d = await r.json();
        if (!alive) return;
        if (r.ok) setData(d);
        else setError(d.error ?? "Could not load times.");
      })
      .catch(() => alive && setError("Could not load times."));
    return () => {
      alive = false;
    };
  }, [listingId]);
  return { data, error };
}

export function SlotPicker({ days, value, onChange }: { days: SlotDay[]; value: string | null; onChange: (iso: string) => void }) {
  const [day, setDay] = useState(() => days.find((d) => d.slots.some((s) => s.startsAt === value))?.date ?? days[0]?.date);
  const current = days.find((d) => d.date === day) ?? days[0];
  if (!days.length) return <p className="rounded-xl bg-ink-50 p-4 text-sm text-ink-600">No free times in the next two weeks.</p>;
  return (
    <div>
      <div className="no-scrollbar -mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1" role="tablist" aria-label="Day">
        {days.map((d) => (
          <button
            key={d.date}
            type="button"
            role="tab"
            aria-selected={d.date === current.date}
            onClick={() => setDay(d.date)}
            className="chip shrink-0 px-3 py-1.5 text-sm"
            data-active={d.date === current.date}
          >
            {d.label}
          </button>
        ))}
      </div>
      <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-4">
        {current.slots.map((s) => (
          <button
            key={s.startsAt}
            type="button"
            onClick={() => onChange(s.startsAt)}
            className={cn(
              "h-10 rounded-xl border text-sm font-medium transition",
              value === s.startsAt ? "border-brand-600 bg-brand-700 text-white" : "border-ink-200 bg-white text-ink-800 hover:border-brand-400",
            )}
          >
            {s.label}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Tenant books a visit to the home. */
export function BookingModal({ listingId, userName, onClose }: { listingId: string; userName: string; onClose: () => void }) {
  const router = useRouter();
  const { data, error } = useSlots(listingId);
  const [slot, setSlot] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [name, setName] = useState(userName);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!slot) return;
    setBusy(true);
    const res = await fetch(`/api/listings/${listingId}/viewings`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ startsAt: slot, note, ...(userName ? {} : { name }) }),
    });
    const d = await res.json();
    setBusy(false);
    if (!res.ok) return toast.error(d.error);
    toast.success("Request sent. The owner will confirm the time.");
    router.push("/viewings");
    router.refresh();
  };

  return (
    <Modal title="Book a visit" onClose={onClose}>
      {error ? (
        <p className="text-sm text-red-700">{error}</p>
      ) : !data ? (
        <div className="space-y-3">
          <Skeleton className="h-10" />
          <Skeleton className="h-24" />
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-5">
          <div>
            <div className="label">Pick a time (Dhaka time, {data.slotMinutes} min)</div>
            <SlotPicker days={data.days} value={slot} onChange={setSlot} />
          </div>
          {!userName && (
            <div>
              <label className="label" htmlFor="bk-name">Your name</label>
              <input id="bk-name" className="input" required minLength={2} value={name} onChange={(e) => setName(e.target.value)} />
            </div>
          )}
          <div>
            <label className="label" htmlFor="bk-note">Note for the owner (optional)</label>
            <input id="bk-note" className="input" maxLength={500} placeholder="e.g. I’ll come with my wife" value={note} onChange={(e) => setNote(e.target.value)} />
          </div>
          <Button type="submit" size="lg" className="w-full" disabled={!slot || busy}>
            <CalendarCheck className="h-[18px] w-[18px]" /> {busy ? "Sending…" : "Request this time"}
          </Button>
        </form>
      )}
    </Modal>
  );
}
