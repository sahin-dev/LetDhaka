import type { Metadata } from "next";
import Link from "next/link";
import { ExternalLink } from "lucide-react";
import type { Types } from "mongoose";
import { Badge, EmptyState } from "@/components/ui";
import { PAGE_SIZE, pageOf, type AdminSearchParams } from "@/lib/admin";
import { requireAdmin } from "@/lib/auth";
import { ADMIN_SLA_HOURS, LISTING_STATUS, REPORT_REASONS, type ListingStatus, type ReportReason } from "@/lib/constants";
import { formatBDT, formatPhone, timeAgo } from "@/lib/format";
import { AgentProfile, Listing, Report, User } from "@/lib/models";
import { ReportActions } from "../actions";
import { AdminHeader, Age, Pager } from "../admin-ui";

export const metadata: Metadata = { title: "Reports" };

type Group = {
  _id: Types.ObjectId;
  oldest: Date;
  scam: number;
  count: number;
  reports: { id: Types.ObjectId; reason: ReportReason; details: string; reporter: Types.ObjectId; at: Date }[];
};

export default async function ReportsQueue({ searchParams }: { searchParams: AdminSearchParams }) {
  await requireAdmin();
  const { page, skip } = pageOf(await searchParams);
  // One entry per reported listing: scam reports first, then the most-reported, then the longest waiting.
  const [result] = await Report.aggregate<{ items: Group[]; total: { n: number }[] }>([
    { $match: { status: "open" } },
    { $sort: { createdAt: 1 } },
    {
      $group: {
        _id: "$listing",
        oldest: { $min: "$createdAt" },
        scam: { $max: { $cond: [{ $eq: ["$reason", "scam"] }, 1, 0] } },
        count: { $sum: 1 },
        reports: { $push: { id: "$_id", reason: "$reason", details: "$details", reporter: "$reporter", at: "$createdAt" } },
      },
    },
    { $sort: { scam: -1, count: -1, oldest: 1 } },
    { $facet: { items: [{ $skip: skip }, { $limit: PAGE_SIZE }], total: [{ $count: "n" }] } },
  ]);
  const groups = result?.items ?? [];
  const total = result?.total[0]?.n ?? 0;

  const listings = await Listing.find({ _id: { $in: groups.map((g) => g._id) } }).select("title status area rent owner agent moderation.hold").lean();
  const agents = await AgentProfile.find({ user: { $in: listings.flatMap((l) => (l.agent ? [l.agent] : [])) } }).select("user displayName").lean();
  const agentName = new Map(agents.map((a) => [String(a.user), a.displayName]));
  const lMap = new Map(listings.map((l) => [String(l._id), l]));
  const people = await User.find({ _id: { $in: [...groups.flatMap((g) => g.reports.map((r) => r.reporter)), ...listings.map((l) => l.owner)] } })
    .select("name phone status")
    .lean();
  const pMap = new Map(people.map((p) => [String(p._id), p]));

  return (
    <>
      <AdminHeader
        title="Reports"
        subtitle={`Tenant reports grouped by listing. Scam reports come first and have a ${ADMIN_SLA_HOURS.scamReports}-hour target; others ${ADMIN_SLA_HOURS.reports} hours. Two “already rented” reports pause a listing automatically. Your decision closes every open report on the listing and each reporter is told the outcome.`}
      />
      {groups.length === 0 ? (
        <EmptyState className="mt-6" title="No open reports" body="Tenants report listings from the listing page." />
      ) : (
        <ul className="mt-6 space-y-3">
          {groups.map((g) => {
            const l = lMap.get(String(g._id));
            const owner = l ? pMap.get(String(l.owner)) : null;
            return (
              <li key={String(g._id)} className={`card flex flex-col gap-5 p-5 lg:flex-row ${g.scam ? "border-red-200" : ""}`}>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Age since={g.oldest} slaHours={g.scam ? ADMIN_SLA_HOURS.scamReports : ADMIN_SLA_HOURS.reports} />
                    <Badge tone={g.count > 1 ? "red" : "neutral"}>
                      {g.count} report{g.count === 1 ? "" : "s"}
                    </Badge>
                  </div>
                  {l ? (
                    <>
                      <Link href={`/listings/${l._id}`} target="_blank" className="mt-2 inline-flex items-center gap-1.5 font-semibold text-ink-900 hover:text-brand-800">
                        {l.title} <ExternalLink className="h-3.5 w-3.5 text-ink-400" />
                      </Link>
                      <div className="mt-0.5 text-sm text-ink-500">
                        {LISTING_STATUS[l.status as ListingStatus]}
                        {l.moderation?.hold ? " by ToLet Dhaka" : ""} · {formatBDT(l.rent)}/month · owner{" "}
                        <Link href={`/admin/users/${l.owner}`} className="font-medium text-ink-800 hover:underline">
                          {owner?.name || "Unnamed"}
                        </Link>{" "}
                        {owner ? formatPhone(owner.phone) : ""}
                        {owner?.status === "suspended" && <span className="font-medium text-red-700"> · suspended</span>}
                        {l.agent && (
                          <>
                            {" "}· agent{" "}
                            <Link href={`/admin/agents?id=${l.agent}`} className="font-medium text-ink-800 hover:underline">
                              {agentName.get(String(l.agent)) ?? "Unknown"}
                            </Link>
                          </>
                        )}
                      </div>
                    </>
                  ) : (
                    <div className="mt-2 font-semibold text-ink-500">Listing deleted by the owner</div>
                  )}
                  <ul className="mt-3 space-y-2 border-l-2 border-ink-100 pl-3">
                    {g.reports.map((r) => {
                      const who = pMap.get(String(r.reporter));
                      return (
                        <li key={String(r.id)} className="text-sm">
                          <div className="flex flex-wrap items-center gap-2">
                            <Badge tone={r.reason === "scam" ? "red" : "amber"}>{REPORT_REASONS[r.reason]}</Badge>
                            <span className="text-xs text-ink-500">
                              {timeAgo(r.at)} ·{" "}
                              <Link href={`/admin/users/${r.reporter}`} className="hover:underline">
                                {who?.name || (who ? formatPhone(who.phone) : "a tenant")}
                              </Link>
                            </span>
                          </div>
                          {r.details && <p className="mt-1 text-ink-600">“{r.details}”</p>}
                        </li>
                      );
                    })}
                  </ul>
                </div>
                <ReportActions listingId={String(g._id)} exists={!!l && ["live", "paused", "pending", "expired"].includes(l.status)} count={g.count} />
              </li>
            );
          })}
        </ul>
      )}
      <Pager page={page} total={total} basePath="/admin/reports" params={{}} />
    </>
  );
}
