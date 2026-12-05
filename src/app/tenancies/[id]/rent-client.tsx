"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Modal } from "@/components/modal";
import { Button, cn } from "@/components/ui";
import { PAYMENT_METHODS, PAYMENT_NEEDS_REF, type PaymentMethod } from "@/lib/constants";
import { formatBDT } from "@/lib/format";
import { periodLabel } from "@/lib/rent";

async function send(url: string, method: string, body: unknown) {
  const res = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Something went wrong. Please try again.");
  return data;
}

const digits = (v: string) => v.replace(/\D/g, "").slice(0, 8);

type PaymentProps = {
  tenancyId: string;
  role: "landlord" | "tenant";
  periods: string[]; // months to offer, newest first
  suggestedPeriod: string;
  rent: number;
  serviceCharge: number;
  today: string;
};

/** Owner: record a payment and issue a receipt. Tenant: report a payment for the owner to confirm. */
export function PaymentButton(p: PaymentProps) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button size="sm" onClick={() => setOpen(true)}>
        {p.role === "landlord" ? "Record a payment" : "I’ve paid rent"}
      </Button>
      {open && <PaymentDialog {...p} onClose={() => setOpen(false)} />}
    </>
  );
}

function PaymentDialog({ tenancyId, role, periods, suggestedPeriod, rent, serviceCharge, today, onClose }: PaymentProps & { onClose: () => void }) {
  const router = useRouter();
  const [f, setF] = useState({
    period: suggestedPeriod,
    rent: String(rent),
    serviceCharge: String(serviceCharge || ""),
    other: "",
    otherNote: "",
    method: (role === "tenant" ? "bkash" : "cash") as PaymentMethod,
    reference: "",
    paidOn: today,
    note: "",
  });
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((s) => ({ ...s, [k]: v }));
  const total = Number(f.rent || 0) + Number(f.serviceCharge || 0) + Number(f.other || 0);
  const needsRef = PAYMENT_NEEDS_REF.includes(f.method);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const data = await send(`/api/tenancies/${tenancyId}/payments`, "POST", {
        ...f,
        rent: Number(f.rent || 0),
        serviceCharge: Number(f.serviceCharge || 0),
        other: Number(f.other || 0),
      });
      toast.success(role === "landlord" ? `Receipt ${data.receiptNo} issued` : "Sent to your owner to confirm", {
        description: role === "landlord" ? "Your tenant can see and print it now." : "You get the receipt as soon as they confirm.",
      });
      onClose();
      router.refresh();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title={role === "landlord" ? "Record a rent payment" : "Tell your owner you’ve paid"} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <label className="block">
          <span className="label">For the month of</span>
          <select className="input" value={f.period} onChange={(e) => set("period", e.target.value)}>
            {periods.map((p) => (
              <option key={p} value={p}>
                {periodLabel(p)}
              </option>
            ))}
          </select>
        </label>
        <div className="grid grid-cols-3 gap-3">
          <label className="block">
            <span className="label">Rent (৳)</span>
            <input className="input num" inputMode="numeric" value={f.rent} onChange={(e) => set("rent", digits(e.target.value))} />
          </label>
          <label className="block">
            <span className="label">Service (৳)</span>
            <input className="input num" inputMode="numeric" value={f.serviceCharge} onChange={(e) => set("serviceCharge", digits(e.target.value))} placeholder="0" />
          </label>
          <label className="block">
            <span className="label">Other (৳)</span>
            <input className="input num" inputMode="numeric" value={f.other} onChange={(e) => set("other", digits(e.target.value))} placeholder="0" />
          </label>
        </div>
        {Number(f.other) > 0 && (
          <label className="block">
            <span className="label">What the other amount is for</span>
            <input className="input" value={f.otherNote} onChange={(e) => set("otherNote", e.target.value)} maxLength={120} placeholder="e.g. Gas bill, water bill" />
          </label>
        )}

        <fieldset>
          <legend className="label">Paid by</legend>
          <div className="flex flex-wrap gap-1.5">
            {(Object.keys(PAYMENT_METHODS) as PaymentMethod[]).map((m) => (
              <button
                type="button"
                key={m}
                onClick={() => set("method", m)}
                aria-pressed={f.method === m}
                className={cn(
                  "h-9 rounded-md border px-3 text-[13px] font-medium transition-colors",
                  f.method === m ? "border-ink-900 bg-ink-900 text-white" : "border-ink-300/80 bg-white text-ink-800 hover:border-ink-400",
                )}
              >
                {PAYMENT_METHODS[m]}
              </button>
            ))}
          </div>
        </fieldset>

        <div className="grid gap-3 sm:grid-cols-2">
          {needsRef && (
            <label className="block">
              <span className="label">{f.method === "cheque" ? "Cheque number" : "Transaction ID"}</span>
              <input
                className="input font-mono uppercase"
                value={f.reference}
                onChange={(e) => set("reference", e.target.value.toUpperCase())}
                maxLength={60}
                placeholder={f.method === "bkash" ? "e.g. BGH7K2LMQ1" : ""}
                required={role === "tenant"}
              />
            </label>
          )}
          <label className="block">
            <span className="label">Paid on</span>
            <input className="input" type="date" max={today} value={f.paidOn} onChange={(e) => set("paidOn", e.target.value)} required />
          </label>
        </div>

        <div className="flex items-center justify-between gap-4 border-t border-ink-100 pt-4">
          <div>
            <div className="text-xs text-ink-500">Total</div>
            <div className="num text-lg font-semibold text-ink-900">{formatBDT(total)}</div>
          </div>
          <Button type="submit" disabled={busy || total <= 0}>
            {busy ? "Saving…" : role === "landlord" ? "Issue receipt" : "Send to owner"}
          </Button>
        </div>
        {role === "landlord" && (
          <p className="hint">The receipt gets the next number in your receipt book. It cannot be edited once issued, so check the amount first.</p>
        )}
      </form>
    </Modal>
  );
}

/** Owner's answer to a payment the tenant reported. */
export function ReviewPayment({ tenancyId, paymentId, label }: { tenancyId: string; paymentId: string; label: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const [note, setNote] = useState("");

  const run = async (body: unknown, ok: string) => {
    setBusy(true);
    try {
      await send(`/api/tenancies/${tenancyId}/payments/${paymentId}`, "PATCH", body);
      toast.success(ok);
      setRejecting(false);
      router.refresh();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex gap-2">
      <Button size="sm" disabled={busy} onClick={() => run({ action: "confirm" }, "Receipt issued")}>
        Confirm received
      </Button>
      <Button size="sm" variant="ghost" disabled={busy} onClick={() => setRejecting(true)}>
        Not received
      </Button>
      {rejecting && (
        <Modal title="Payment not received" onClose={() => setRejecting(false)}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              run({ action: "reject", note }, "Your tenant has been told");
            }}
          >
            <p className="text-sm text-ink-600">{label}</p>
            <label className="mt-4 block">
              <span className="label">What should your tenant check?</span>
              <textarea
                className="input h-24 py-2.5"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                maxLength={300}
                placeholder="e.g. No bKash payment with this transaction ID reached my number"
                required
              />
            </label>
            <div className="mt-4 flex justify-end">
              <Button type="submit" variant="danger" disabled={busy || note.trim().length < 3}>
                Mark as not received
              </Button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}

export function PrintButton({ label = "Print" }: { label?: string }) {
  return (
    <Button size="sm" variant="secondary" onClick={() => window.print()} className="print:hidden">
      {label}
    </Button>
  );
}
