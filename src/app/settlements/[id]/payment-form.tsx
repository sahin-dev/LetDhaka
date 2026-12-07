"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui";
import { PAYMENT_METHODS, PAYMENT_NEEDS_REF, type PaymentMethod } from "@/lib/constants";
import { formatBDT } from "@/lib/format";

type Payer = "tenant" | "owner";

/** The tenant or owner reports a payment; the agent records money received. `due` lists who still owes what. */
export function PaymentForm({ id, due, asAgent, today }: { id: string; due: { payer: Payer; amount: number }[]; asAgent: boolean; today: string }) {
  const router = useRouter();
  const [payer, setPayer] = useState<Payer>(due[0].payer);
  const [form, setForm] = useState({ amount: String(due[0].amount), method: "bkash" as PaymentMethod, reference: "", paidOn: today });
  const [busy, setBusy] = useState(false);
  const left = due.find((d) => d.payer === payer)?.amount ?? 0;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const res = await fetch(`/api/settlements/${id}/payments`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...form, amount: Number(form.amount), ...(asAgent ? { payer } : {}) }),
    });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return toast.error(data.error || "Could not save the payment.");
    toast.success(asAgent ? "Recorded. The receipt is issued." : "Sent to the agent to confirm");
    setForm((f) => ({ ...f, reference: "", amount: "" }));
    router.refresh();
  };

  return (
    <form onSubmit={submit} className="card space-y-4 p-5">
      <h2 className="text-[15px] font-semibold text-ink-900">{asAgent ? "Record money you received" : "I have paid"}</h2>
      <div className="grid gap-4 sm:grid-cols-2">
        {asAgent && due.length > 1 && (
          <label className="block">
            <span className="label">Who paid</span>
            <select
              className="input"
              value={payer}
              onChange={(e) => {
                const p = e.target.value as Payer;
                setPayer(p);
                setForm((f) => ({ ...f, amount: String(due.find((d) => d.payer === p)?.amount ?? "") }));
              }}
            >
              {due.map((d) => (
                <option key={d.payer} value={d.payer}>
                  The {d.payer}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="block">
          <span className="label">Amount (৳), up to {formatBDT(left)}</span>
          <input className="input num" inputMode="numeric" required value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value.replace(/\D/g, "").slice(0, 8) })} />
        </label>
        <label className="block">
          <span className="label">Method</span>
          <select className="input" value={form.method} onChange={(e) => setForm({ ...form, method: e.target.value as PaymentMethod })}>
            {(Object.keys(PAYMENT_METHODS) as PaymentMethod[]).map((k) => (
              <option key={k} value={k}>
                {PAYMENT_METHODS[k]}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="label">Date paid</span>
          <input className="input" type="date" required max={today} value={form.paidOn} onChange={(e) => setForm({ ...form, paidOn: e.target.value })} />
        </label>
        {PAYMENT_NEEDS_REF.includes(form.method) && (
          <label className="block">
            <span className="label">Transaction or cheque number</span>
            <input className="input num" required maxLength={60} value={form.reference} onChange={(e) => setForm({ ...form, reference: e.target.value })} />
          </label>
        )}
      </div>
      <Button type="submit" variant="dark" disabled={busy || !form.amount}>
        {busy ? "Saving…" : asAgent ? "Record and issue receipt" : "Send to the agent"}
      </Button>
      <p className="text-xs text-ink-500">ToLet Dhaka does not hold this money. It goes directly to the agent.</p>
    </form>
  );
}
