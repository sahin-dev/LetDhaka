import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { isValidObjectId } from "mongoose";
import { ActionButton } from "@/components/action-button";
import { Notice, PageHeader, StatusDot } from "@/components/ui";
import { publicAgent } from "@/lib/agent-public";
import { requireSide, requireUser } from "@/lib/auth";
import { PAYMENT_METHODS, SETTLEMENT_PAYMENT_STATUS, SETTLEMENT_STATUS, type PaymentMethod, type SettlementStatus } from "@/lib/constants";
import { feeRate, payerText, plainFee } from "@/lib/fees";
import { formatBDT, formatDate, formatDateTime } from "@/lib/format";
import { Listing, Settlement, User, type SettlementPayment } from "@/lib/models";
import { isOpenSettlement, outstanding, paidBy, settlementRole } from "@/lib/settlements";
import { todayYmd } from "@/lib/tenancy";
import { PaymentForm } from "./payment-form";

export const metadata: Metadata = { title: "Agent charge" };

export default async function SettlementPage({ params }: PageProps<"/settlements/[id]">) {
  const { id } = await params;
  const user = await requireUser(`/settlements/${id}`);
  if (!isValidObjectId(id)) notFound();
  const s = await Settlement.findById(id);
  const role = s ? settlementRole(s, user._id) : null;
  if (!s || !role) notFound();
  requireSide(user, role, `/settlements/${id}`);

  const [listing, agent, people] = await Promise.all([
    Listing.findById(s.listing).select("title").lean(),
    publicAgent(s.agent),
    User.find({ _id: { $in: [s.tenant, s.owner] } }).select("name").lean(),
  ]);
  const nameOf = (u: unknown) => people.find((p) => String(p._id) === String(u))?.name;
  const fee = plainFee(s.fee);
  const open = isOpenSettlement(s.status);
  const mine = role === "agent" ? null : role === "tenant" ? ("tenant" as const) : ("owner" as const);
  const due = (mine ? [mine] : (["tenant", "owner"] as const)).map((payer) => ({ payer, amount: outstanding(s, payer, true) })).filter((d) => d.amount > 0);
  const status = s.status as SettlementStatus;

  return (
    <div className="container-page max-w-2xl py-10">
      <PageHeader eyebrow={<span className="num">{s.number}</span>} title={`Agent charge, ${formatBDT(s.amount)}`} subtitle={listing?.title ?? "Listing removed"} />
      <div className="mt-4">
        <StatusDot tone={status === "paid" ? "brand" : status === "disputed" ? "red" : open ? "amber" : "neutral"}>{SETTLEMENT_STATUS[status]}</StatusDot>
      </div>

      {s.status === "disputed" && (
        <Notice tone="amber" className="mt-4" title="ToLet Dhaka is looking at a dispute">
          {s.dispute?.reason} Payments wait until it is decided.
        </Notice>
      )}
      {s.status !== "disputed" && s.dispute?.resolution && (
        <Notice className="mt-4" title="Decision">
          {s.dispute.resolution}
        </Notice>
      )}

      <dl className="card mt-6 px-5 py-2">
        <div className="kv">
          <dt>Agent</dt>
          <dd>
            <Link href={`/agents/${s.agent}`} className="link">
              {agent?.name ?? "Agent"}
            </Link>
          </dd>
        </div>
        <div className="kv">
          <dt>Agreement</dt>
          <dd>
            <Link href={`/agreements/${s.agreement}`} className="link num">
              {s.agreementNumber}
            </Link>
          </dd>
        </div>
        {fee && (
          <div className="kv">
            <dt>Agreed charge</dt>
            <dd>
              {feeRate(fee)}, {payerText(fee)}
            </dd>
          </div>
        )}
        <div className="kv">
          <dt>Monthly rent in the agreement</dt>
          <dd className="num">{formatBDT(s.rentBasis)}</dd>
        </div>
        {(["tenant", "owner"] as const).map((p) => (
          <div key={p} className="kv">
            <dt>
              {p === "tenant" ? "Tenant" : "Owner"}
              {nameOf(p === "tenant" ? s.tenant : s.owner) ? ` · ${nameOf(p === "tenant" ? s.tenant : s.owner)}` : ""}
            </dt>
            <dd className="num">
              {formatBDT(paidBy(s, p))} of {formatBDT(s.shares?.[p] ?? 0)} paid
            </dd>
          </div>
        ))}
      </dl>

      {s.payments.length > 0 && (
        <section className="mt-8">
          <h2 className="mb-3 text-[15px] font-semibold text-ink-900">Payments</h2>
          <ul className="card divide-y divide-ink-100">
            {s.payments.map((p: SettlementPayment) => (
              <li key={String(p._id)} className="flex flex-wrap items-center justify-between gap-3 p-4">
                <div className="min-w-0 text-sm">
                  <div className="num font-medium text-ink-900">
                    {formatBDT(p.amount)} from the {p.payer}
                  </div>
                  <div className="text-[13px] text-ink-500">
                    {PAYMENT_METHODS[p.method as PaymentMethod]}
                    {p.reference && (role === "agent" || p.payer === mine) ? ` · ${p.reference}` : ""} · {formatDate(`${p.paidOn}T06:00:00Z`)}
                  </div>
                  <div className="text-[13px] text-ink-600">
                    {SETTLEMENT_PAYMENT_STATUS[p.status as keyof typeof SETTLEMENT_PAYMENT_STATUS]}
                    {p.receiptNo && (
                      <>
                        {" "}
                        · receipt <b className="num">{p.receiptNo}</b>
                      </>
                    )}
                  </div>
                </div>
                {role === "agent" && p.status === "reported" && open && (
                  <div className="flex gap-2">
                    <ActionButton url={`/api/settlements/${id}/payments/${p._id}`} body={{ action: "confirm" }} done="Receipt issued" variant="dark">
                      I received it
                    </ActionButton>
                    <ActionButton url={`/api/settlements/${id}/payments/${p._id}`} body={{ action: "reject" }} done="Marked as not received" confirm={{ title: "Money not received?", text: "The payer is told and can correct it or open a dispute.", action: "Not received" }}>
                      Not received
                    </ActionButton>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {open && due.length > 0 && (
        <div className="mt-8">
          <PaymentForm key={due.map((d) => `${d.payer}${d.amount}`).join()} id={id} due={due} asAgent={role === "agent"} today={todayYmd()} />
        </div>
      )}

      {open && (
        <div className="mt-6">
          <ActionButton
            url={`/api/settlements/${id}/dispute`}
            done="Dispute opened"
            variant="ghost"
            confirm={{ title: "Ask ToLet Dhaka to decide", text: "Payments wait until our team has looked at the agreement and your explanation.", action: "Open dispute" }}
            note={{ field: "reason", label: "What is wrong?", required: true }}
          >
            Something is wrong with this charge
          </ActionButton>
        </div>
      )}

      <section className="mt-10">
        <h2 className="mb-3 text-[15px] font-semibold text-ink-900">History</h2>
        <ol className="space-y-2 text-[13px] text-ink-600">
          {s.events.map((e: { at: Date; text: string }, i: number) => (
            <li key={i}>
              <span className="num text-ink-500">{formatDateTime(e.at)}</span> · {e.text}
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
