import type { Metadata } from "next";
import Link from "next/link";
import { Download } from "lucide-react";
import { MetricRow } from "@/components/metric";
import { EmptyState, PageHeader, StatusDot, buttonClass } from "@/components/ui";
import { requireAgent } from "@/lib/agent-page";
import { SETTLEMENT_STATUS, type SettlementStatus } from "@/lib/constants";
import { formatBDT, formatDate } from "@/lib/format";
import { Listing, Settlement, type SettlementPayment } from "@/lib/models";
import { isOpenSettlement, paidTotal } from "@/lib/settlements";

export const metadata: Metadata = { title: "Charges and earnings" };

/** One CSV cell. A leading quote stops spreadsheet programs running a value as a formula. */
const cell = (v: string | number) => `"${String(v).replace(/^([=+\-@])/, "'$1").replace(/"/g, '""')}"`;

export default async function AgentEarningsPage() {
  const { user } = await requireAgent("/agent/earnings");
  const rows = await Settlement.find({ agent: user._id }).sort({ createdAt: -1 }).limit(500);
  const listings = await Listing.find({ _id: { $in: rows.map((r) => r.listing) } }).select("title").lean();
  const titles = new Map(listings.map((l) => [String(l._id), l.title]));

  const live = rows.filter((r) => r.status !== "void");
  const received = live.reduce((n, r) => n + paidTotal(r), 0);
  const outstanding = live.filter((r) => isOpenSettlement(r.status)).reduce((n, r) => n + r.amount - paidTotal(r), 0);
  const disputed = rows.filter((r) => r.status === "disputed").length;

  const csv = [
    ["Charge", "Date", "Agreement", "Home", "Amount", "Received", "Status"],
    ...rows.map((r) => [r.number, new Date(r.get("createdAt")).toISOString().slice(0, 10), r.agreementNumber, titles.get(String(r.listing)) ?? "", r.amount, paidTotal(r), SETTLEMENT_STATUS[r.status as SettlementStatus]]),
  ]
    .map((line) => line.map(cell).join(","))
    .join("\r\n");

  return (
    <div className="container-page max-w-4xl py-10">
      <PageHeader
        title="Charges and earnings"
        subtitle="A charge is created when a tenant and an owner both sign an agreement you prepared."
        actions={
          rows.length ? (
            <a className={buttonClass({ variant: "secondary" })} download="agent-charges.csv" href={`data:text/csv;charset=utf-8,${encodeURIComponent(`﻿${csv}`)}`}>
              <Download className="h-4 w-4" /> Export CSV
            </a>
          ) : undefined
        }
      />
      <div className="mt-6">
        <MetricRow
          items={[
            { label: "Charges", value: live.length },
            { label: "Received", value: formatBDT(received) },
            { label: "Still to collect", value: formatBDT(outstanding), warn: outstanding > 0 },
            { label: "In dispute", value: disputed, warn: disputed > 0 },
          ]}
        />
      </div>
      {rows.length === 0 ? (
        <EmptyState className="mt-8" title="No charges yet" body="Your first appears after a signed agreement." />
      ) : (
        <ul className="mt-8 divide-y divide-ink-100 rounded-xl border border-ink-200 bg-white">
          {rows.map((r) => (
            <li key={String(r._id)}>
              <Link href={`/settlements/${r._id}`} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 transition-colors hover:bg-ink-50">
                <div className="min-w-0">
                  <div className="num font-mono text-[12px] text-ink-500">
                    {r.number} · {formatDate(r.get("createdAt"))}
                  </div>
                  <div className="truncate text-sm font-medium text-ink-900">{titles.get(String(r.listing)) ?? "Listing removed"}</div>
                  {r.payments.some((p: SettlementPayment) => p.status === "reported") && <div className="text-[13px] text-amber-700">A payment is waiting for you to confirm</div>}
                </div>
                <div className="text-right">
                  <div className="num font-semibold text-ink-900">{formatBDT(r.amount)}</div>
                  <div className="num text-[13px] text-ink-500">received {formatBDT(paidTotal(r))}</div>
                  <StatusDot tone={r.status === "paid" ? "brand" : r.status === "disputed" ? "red" : isOpenSettlement(r.status) ? "amber" : "neutral"}>
                    {SETTLEMENT_STATUS[r.status as SettlementStatus]}
                  </StatusDot>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
