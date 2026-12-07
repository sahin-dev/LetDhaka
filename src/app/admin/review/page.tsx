import type { Metadata } from "next";
import Link from "next/link";
import { AlertTriangle, ExternalLink } from "lucide-react";
import { Badge, EmptyState } from "@/components/ui";
import { pageOf, type AdminSearchParams } from "@/lib/admin";
import { requireAdmin } from "@/lib/auth";
import { ADMIN_SLA_HOURS, IDENTITY_STATUS, UNIT_TYPES, type IdentityStatus } from "@/lib/constants";
import { feeRate, payerText } from "@/lib/fees";
import { formatBDT, formatPhone, timeAgo } from "@/lib/format";
import { FLAG_LABELS, toDTO } from "@/lib/listings";
import { AgentProfile, Listing, Mandate, Report, User, type ListingDoc } from "@/lib/models";
import { ReviewActions } from "../actions";
import { AdminHeader, Age, Pager } from "../admin-ui";

export const metadata: Metadata = { title: "Listing review" };

export default async function ReviewQueue({ searchParams }: { searchParams: AdminSearchParams }) {
  await requireAdmin();
  const { page, skip, limit } = pageOf(await searchParams);
  const filter = { status: "pending" };
  const [docs, total] = await Promise.all([
    Listing.find(filter).sort({ createdAt: 1 }).skip(skip).limit(limit).lean<ListingDoc[]>(),
    Listing.countDocuments(filter),
  ]);
  const ownerIds = [...new Set(docs.map((d) => String(d.owner)))];
  const agentIds = docs.flatMap((d) => (d.agent ? [d.agent] : []));
  const [agents, mandates] = await Promise.all([
    AgentProfile.find({ user: { $in: agentIds } }).select("user displayName").lean(),
    Mandate.find({ listing: { $in: docs.map((d) => d._id) }, status: "active" }).select("listing confirmedAt").lean(),
  ]);
  const agentName = new Map(agents.map((a) => [String(a.user), a.displayName]));
  const confirmed = new Map(mandates.map((m) => [String(m.listing), m.confirmedAt]));
  const [owners, ownerListings] = await Promise.all([
    User.find({ _id: { $in: ownerIds } }).select("name phone createdAt identity.status status").lean(),
    Listing.find({ owner: { $in: ownerIds } }).select("owner status").lean(),
  ]);
  const reported = await Report.aggregate<{ _id: unknown; n: number }>([
    { $match: { listing: { $in: ownerListings.map((l) => l._id) }, status: { $ne: "dismissed" } } },
    { $group: { _id: "$listing", n: { $sum: 1 } } },
  ]);
  const ownerMap = new Map(owners.map((o) => [String(o._id), o]));
  // Owner track record: listings, earlier rejections, and upheld or open reports against any of their listings.
  const ownerOf = new Map(ownerListings.map((l) => [String(l._id), String(l.owner)]));
  const track = new Map<string, { total: number; rejected: number; reports: number }>();
  const rec = (id: string) => track.get(id) ?? track.set(id, { total: 0, rejected: 0, reports: 0 }).get(id)!;
  for (const l of ownerListings) {
    const t = rec(String(l.owner));
    t.total++;
    if (l.status === "rejected") t.rejected++;
  }
  for (const r of reported) rec(ownerOf.get(String(r._id)) ?? "").reports += r.n;

  return (
    <>
      <AdminHeader
        title="Listing review"
        subtitle={`Listings the automatic checks flagged, oldest first. Target: a decision within ${ADMIN_SLA_HOURS.review} hours. Approving puts the listing live and alerts matching saved searches.`}
      />
      {docs.length === 0 ? (
        <EmptyState className="mt-6" title="The queue is clear" body="Every new listing has been reviewed." />
      ) : (
        <ul className="mt-6 space-y-3">
          {docs.map((d) => {
            const l = toDTO(d, { privileged: true });
            const ownerId = String(d.owner);
            const owner = ownerMap.get(ownerId);
            const h = track.get(ownerId);
            const ok = confirmed.get(l.id);
            const reports = h?.reports ?? 0;
            const idStatus = (owner?.identity?.status ?? "none") as IdentityStatus;
            return (
              <li key={l.id} className="card flex flex-col gap-5 p-5 lg:flex-row">
                <div className="grid h-32 w-full shrink-0 grid-cols-4 gap-1 overflow-hidden rounded-lg bg-ink-100 sm:w-52 sm:grid-cols-2">
                  {l.images.slice(0, 4).map((src) => (
                    <img key={src} src={src.replace("w=1400", "w=300")} alt="" className="h-full w-full object-cover" />
                  ))}
                  {l.images.length === 0 && <span className="col-span-full self-center text-center text-xs text-ink-500">No photos</span>}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Age since={d.createdAt} slaHours={ADMIN_SLA_HOURS.review} />
                    {(l.flags ?? []).map((f) => (
                      <Badge key={f} tone="amber">
                        <AlertTriangle className="h-3 w-3" /> {FLAG_LABELS[f] ?? f}
                      </Badge>
                    ))}
                  </div>
                  <Link href={`/listings/${l.id}`} target="_blank" className="mt-2 inline-flex items-center gap-1.5 font-semibold text-ink-900 hover:text-brand-800">
                    {l.title} <ExternalLink className="h-3.5 w-3.5 text-ink-400" />
                  </Link>
                  <div className="mt-0.5 text-sm text-ink-500">
                    {UNIT_TYPES[l.type]} · {l.areaName} · {formatBDT(l.rent)}/month · total {formatBDT(l.totalMonthlyCost)} · {l.images.length} photos
                  </div>
                  <p className="mt-2 line-clamp-3 text-sm leading-relaxed text-ink-600">{l.description || <em>No description</em>}</p>
                  {d.agent && (
                    <div className="mt-3 rounded-lg bg-ink-50 px-3 py-2 text-[13px] text-ink-600">
                      Listed by agent{" "}
                      <Link href={`/admin/agents?id=${d.agent}`} className="font-medium text-ink-900 hover:underline">
                        {agentName.get(String(d.agent)) ?? "Unknown"}
                      </Link>
                      {l.agentFee && ` · charge ${feeRate(l.agentFee)}, ${payerText(l.agentFee)}`}
                      {ok ? <span> · owner confirmed {timeAgo(ok)}</span> : <span className="font-medium text-red-700"> · owner has not confirmed</span>}
                    </div>
                  )}
                  <div className="mt-3 rounded-lg bg-ink-50 px-3 py-2 text-[13px] text-ink-600">
                    <Link href={`/admin/users/${ownerId}`} className="font-medium text-ink-900 hover:underline">
                      {owner?.name || "Unnamed owner"}
                    </Link>{" "}
                    · {owner ? formatPhone(owner.phone) : "?"}
                    {" "}· {IDENTITY_STATUS[idStatus]} · joined {owner ? timeAgo(owner.createdAt) : "?"}
                    {h && h.total > 1 && ` · ${h.total} listings`}
                    {!!h?.rejected && <span className="font-medium text-red-700"> · {h.rejected} rejected before</span>}
                    {reports > 0 && <span className="font-medium text-red-700"> · {reports} reports on their listings</span>}
                  </div>
                </div>
                <ReviewActions listingId={l.id} title={l.title} />
              </li>
            );
          })}
        </ul>
      )}
      <Pager page={page} total={total} basePath="/admin/review" params={{}} />
    </>
  );
}
