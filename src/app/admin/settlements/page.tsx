import type { Metadata } from "next";
import Link from "next/link";
import { EmptyState, Notice, StatusDot } from "@/components/ui";
import { pageOf, param, type AdminSearchParams } from "@/lib/admin";
import { requireAdmin } from "@/lib/auth";
import { ADMIN_SLA_HOURS, PAYMENT_METHODS, SETTLEMENT_PAYMENT_STATUS, SETTLEMENT_STATUS, type PaymentMethod, type SettlementStatus } from "@/lib/constants";
import { feeRate, payerText, plainFee } from "@/lib/fees";
import { formatBDT, formatDateTime, formatPhone, timeAgo } from "@/lib/format";
import { Listing, Settlement, User, type SettlementDoc, type SettlementPayment } from "@/lib/models";
import { paidBy } from "@/lib/settlements";
import { ChargeDecision } from "../agent-actions";
import { AdminHeader, Age, FilterBar, Pager } from "../admin-ui";

export const metadata: Metadata = { title: "Agent charges" };

export default async function AdminSettlements({ searchParams }: { searchParams: AdminSearchParams }) {
  await requireAdmin();
  const sp = await searchParams;
  const { page, skip, limit } = pageOf(sp);
  const asked = param(sp, "status");
  const status = asked === "all" || asked in SETTLEMENT_STATUS ? asked : "disputed";
  const id = param(sp, "id");
  const filter = /^[a-f0-9]{24}$/.test(id) ? { _id: id } : status === "all" ? {} : { status };

  const [docs, total] = await Promise.all([
    Settlement.find(filter)
      .sort(status === "disputed" ? { "dispute.at": 1 } : { createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean<SettlementDoc[]>(),
    Settlement.countDocuments(filter),
  ]);
  const [people, listings] = await Promise.all([
    User.find({ _id: { $in: docs.flatMap((d) => [d.agent, d.owner, d.tenant]) } }).select("name phone").lean(),
    Listing.find({ _id: { $in: docs.map((d) => d.listing) } }).select("title").lean(),
  ]);
  const uMap = new Map(people.map((p) => [String(p._id), p]));
  const lMap = new Map(listings.map((l) => [String(l._id), l.title]));
  const person = (userId: unknown, role: string) => {
    const u = uMap.get(String(userId));
    return (
      <div className="kv">
        <dt>{role}</dt>
        <dd>
          <Link href={`/admin/users/${userId}`} className="font-medium text-ink-900 hover:underline">
            {u?.name || "Unnamed"}
          </Link>{" "}
          <span className="num text-ink-500">{u ? formatPhone(u.phone) : ""}</span>
        </dd>
      </div>
    );
  };

  return (
    <>
      <AdminHeader
        title="Agent charges"
        subtitle={`Charges agents earn on signed agreements. Disputes wait here; target ${ADMIN_SLA_HOURS.disputes} hours. A decision can lower or cancel a charge, never raise it.`}
      />
      <FilterBar
        action="/admin/settlements"
        selects={[
          { name: "status", label: "Status", value: status, options: [{ value: "disputed", label: SETTLEMENT_STATUS.disputed }, { value: "all", label: "All charges" }, ...Object.entries(SETTLEMENT_STATUS).filter(([v]) => v !== "disputed").map(([value, label]) => ({ value, label }))] },
        ]}
      />
      {docs.length === 0 ? (
        <EmptyState className="mt-6" title={status === "disputed" ? "No disputes waiting" : "No charges here"} />
      ) : (
        <ul className="mt-5 space-y-3">
          {docs.map((s) => {
            const fee = plainFee(s.fee);
            const shares = { tenant: s.shares?.tenant ?? 0, owner: s.shares?.owner ?? 0 };
            const paid = { tenant: paidBy(s, "tenant"), owner: paidBy(s, "owner") };
            const open = ["disputed", "due", "part_paid"].includes(s.status);
            return (
              <li key={String(s._id)} className="card p-5">
                <div className="flex flex-wrap items-center gap-2">
                  {s.status === "disputed" && <Age since={s.dispute?.at} slaHours={ADMIN_SLA_HOURS.disputes} />}
                  <span className="num font-mono text-sm font-semibold text-ink-900">{s.number}</span>
                  <StatusDot tone={s.status === "paid" ? "brand" : s.status === "disputed" ? "red" : open ? "amber" : "neutral"}>{SETTLEMENT_STATUS[s.status as SettlementStatus]}</StatusDot>
                  <span className="num ml-auto text-lg font-semibold text-ink-900">{formatBDT(s.amount)}</span>
                </div>
                <p className="mt-1 text-sm text-ink-500">
                  {lMap.get(String(s.listing)) ?? "A deleted listing"} · agreement {s.agreementNumber} · raised {timeAgo(s.createdAt)}
                </p>

                {s.dispute?.at && !s.dispute.resolvedAt && (
                  <Notice className="mt-3" tone="amber" title={`Disputed by the ${s.dispute.role === "landlord" ? "owner" : s.dispute.role} ${timeAgo(s.dispute.at)}`}>
                    {s.dispute.reason}
                  </Notice>
                )}
                {s.dispute?.resolvedAt && <p className="mt-2 text-sm text-ink-700">Decision: {s.dispute.resolution}</p>}

                <dl className="mt-3 text-sm">
                  {person(s.agent, "Agent")}
                  {person(s.tenant, "Tenant")}
                  {person(s.owner, "Owner")}
                  {fee && (
                    <div className="kv">
                      <dt>Agreed charge</dt>
                      <dd>
                        {feeRate(fee)} on rent {formatBDT(s.rentBasis)}, {payerText(fee)}
                      </dd>
                    </div>
                  )}
                  <div className="kv">
                    <dt>Paid so far</dt>
                    <dd className="num">
                      Tenant {formatBDT(paid.tenant)} of {formatBDT(shares.tenant)} · Owner {formatBDT(paid.owner)} of {formatBDT(shares.owner)}
                    </dd>
                  </div>
                </dl>

                {(s.payments.length > 0 || s.events.length > 0) && (
                  <details className="mt-3">
                    <summary className="cursor-pointer text-[13px] font-medium text-ink-700 hover:text-ink-900">Payments and history</summary>
                    <ul className="mt-2 space-y-1 text-[13px] text-ink-600">
                      {(s.payments as SettlementPayment[]).map((p) => (
                        <li key={String(p._id)} className="num">
                          {p.paidOn} · {p.payer} · {formatBDT(p.amount)} · {PAYMENT_METHODS[p.method as PaymentMethod]}
                          {p.reference ? ` · ${p.reference}` : ""} · {SETTLEMENT_PAYMENT_STATUS[p.status as keyof typeof SETTLEMENT_PAYMENT_STATUS]}
                        </li>
                      ))}
                    </ul>
                    <ol className="mt-3 space-y-1 border-l-2 border-ink-100 pl-3 text-[13px] text-ink-600">
                      {s.events.map((e, i) => (
                        <li key={i}>
                          <span className="text-ink-500">{formatDateTime(e.at)}</span> · {e.text}
                        </li>
                      ))}
                    </ol>
                  </details>
                )}

                {open && <ChargeDecision key={`${s.status}-${s.amount}`} id={String(s._id)} number={s.number} disputed={s.status === "disputed"} shares={shares} paid={paid} />}
              </li>
            );
          })}
        </ul>
      )}
      <Pager page={page} total={total} basePath="/admin/settlements" params={{ status: asked }} />
    </>
  );
}
