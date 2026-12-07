import type { Metadata } from "next";
import Link from "next/link";
import { isValidObjectId } from "mongoose";
import { Badge, StatusDot } from "@/components/ui";
import { escapeRegex, pageOf, param, type AdminSearchParams } from "@/lib/admin";
import { requireAdmin } from "@/lib/auth";
import { LISTING_STATUS, UNIT_TYPES, type ListingStatus, type UnitType } from "@/lib/constants";
import { formatBDT, formatPhone, normalizePhone, timeAgo } from "@/lib/format";
import { AREA_OPTIONS, type MongoQuery } from "@/lib/listings";
import { AgentProfile, Listing, Report, User } from "@/lib/models";
import { ListingModeration } from "../actions";
import { AdminHeader, DataTable, FilterBar, Pager, td, th } from "../admin-ui";

export const metadata: Metadata = { title: "Listings" };

const TONE: Record<ListingStatus, "brand" | "amber" | "red" | "neutral" | "blue"> = {
  live: "brand",
  pending: "amber",
  paused: "neutral",
  rented: "blue",
  expired: "neutral",
  rejected: "red",
  awaiting_owner: "amber",
};
const HOLD: Record<string, string> = { suspension: "Account suspended", agent: "Agent paused", mandate: "No owner permission", admin: "Held" };
const AREA_NAME = new Map(AREA_OPTIONS.map((a) => [a.value, a.label]));

export default async function AdminListings({ searchParams }: { searchParams: AdminSearchParams }) {
  await requireAdmin();
  const sp = await searchParams;
  const { page, skip, limit } = pageOf(sp);
  const q = param(sp, "q");
  const status = param(sp, "status");
  const area = param(sp, "area");

  const filter: MongoQuery = {};
  if (status === "held") filter["moderation.hold"] = { $ne: null };
  else if (status in LISTING_STATUS) filter.status = status;
  if (area && AREA_NAME.has(area)) filter.area = area;
  if (q) {
    const phone = normalizePhone(q);
    if (isValidObjectId(q)) filter._id = q;
    else if (phone) {
      const owner = await User.findOne({ phone }).select("_id").lean();
      filter.$or = [{ owner: owner?._id ?? null }, ...(owner ? [{ agent: owner._id }] : [])];
    } else {
      const rx = new RegExp(escapeRegex(q), "i");
      filter.$or = [{ title: rx }, { buildingName: rx }, { road: rx }, { landmark: rx }];
    }
  }

  const [docs, total] = await Promise.all([
    Listing.find(filter).sort({ updatedAt: -1 }).skip(skip).limit(limit).select("title type area rent status owner agent moderation.hold moderation.note updatedAt createdAt stats.leads").lean(),
    Listing.countDocuments(filter),
  ]);
  const agents = await AgentProfile.find({ user: { $in: docs.flatMap((d) => (d.agent ? [d.agent] : [])) } }).select("user displayName").lean();
  const agentName = new Map(agents.map((a) => [String(a.user), a.displayName]));
  const [owners, openReports] = await Promise.all([
    User.find({ _id: { $in: docs.map((d) => d.owner) } }).select("name phone status").lean(),
    Report.aggregate<{ _id: unknown; n: number }>([{ $match: { listing: { $in: docs.map((d) => d._id) }, status: "open" } }, { $group: { _id: "$listing", n: { $sum: 1 } } }]),
  ]);
  const oMap = new Map(owners.map((o) => [String(o._id), o]));
  const rMap = new Map(openReports.map((r) => [String(r._id), r.n]));

  return (
    <>
      <AdminHeader title="Listings" subtitle="Every listing on ToLet Dhaka. Search by title, road, building, owner phone number or listing ID." />
      <FilterBar
        action="/admin/listings"
        q={q}
        placeholder="Title, road, owner or agent phone, or ID"
        selects={[
          {
            name: "status",
            label: "Status",
            value: status,
            options: [{ value: "", label: "All statuses" }, ...Object.entries(LISTING_STATUS).map(([value, label]) => ({ value, label })), { value: "held", label: "Held by ToLet Dhaka" }],
          },
          { name: "area", label: "Area", value: area, options: [{ value: "", label: "All areas" }, ...AREA_OPTIONS.map((a) => ({ value: a.value, label: a.label }))] },
        ]}
      />
      <DataTable
        head={
          <tr>
            <th className={th}>Listing</th>
            <th className={th}>Owner</th>
            <th className={`${th} text-right`}>Rent</th>
            <th className={th}>Status</th>
            <th className={th}>Updated</th>
            <th className={`${th} text-right`}>Actions</th>
          </tr>
        }
        empty={docs.length === 0 && <p className="px-4 py-10 text-center text-sm text-ink-500">No listings match these filters.</p>}
      >
        {docs.map((d) => {
          const owner = oMap.get(String(d.owner));
          const reports = rMap.get(String(d._id)) ?? 0;
          return (
            <tr key={String(d._id)} className="hover:bg-ink-50/60">
              <td className={`${td} max-w-xs`}>
                <Link href={`/listings/${d._id}`} target="_blank" className="line-clamp-1 font-medium text-ink-900 hover:text-brand-800">
                  {d.title}
                </Link>
                <div className="text-xs text-ink-500">
                  {UNIT_TYPES[d.type as UnitType]} · {AREA_NAME.get(d.area) ?? d.area} · {d.stats?.leads ?? 0} enquiries
                </div>
              </td>
              <td className={`${td} whitespace-nowrap`}>
                <Link href={`/admin/users/${d.owner}`} className="font-medium text-ink-800 hover:underline">
                  {owner?.name || "Unnamed"}
                </Link>
                <div className="num text-xs text-ink-500">
                  {owner ? formatPhone(owner.phone) : "?"}
                  {owner?.status === "suspended" && <span className="font-medium text-red-700"> · suspended</span>}
                </div>
                {d.agent && (
                  <Link href={`/admin/agents?id=${d.agent}`} className="text-xs text-ink-600 hover:underline">
                    Agent: {agentName.get(String(d.agent)) ?? "Unknown"}
                  </Link>
                )}
              </td>
              <td className={`${td} num text-right`}>{formatBDT(d.rent)}</td>
              <td className={td}>
                <StatusDot tone={TONE[d.status as ListingStatus]}>{LISTING_STATUS[d.status as ListingStatus]}</StatusDot>
                <div className="mt-1 flex flex-wrap gap-1">
                  {d.moderation?.hold && (
                    <Badge tone="red" className="whitespace-nowrap text-[11px]">
                      {HOLD[d.moderation.hold] ?? "Held"}
                    </Badge>
                  )}
                  {reports > 0 && (
                    <Link href="/admin/reports">
                      <Badge tone="amber" className="whitespace-nowrap text-[11px]">
                        {reports} open report{reports === 1 ? "" : "s"}
                      </Badge>
                    </Link>
                  )}
                </div>
              </td>
              <td className={`${td} whitespace-nowrap text-ink-500`}>{timeAgo(d.updatedAt)}</td>
              <td className={`${td} text-right`}>
                <ListingModeration listingId={String(d._id)} title={d.title} status={d.status} held={d.moderation?.hold === "admin"} />
              </td>
            </tr>
          );
        })}
      </DataTable>
      <Pager page={page} total={total} basePath="/admin/listings" params={{ q, status, area }} />
    </>
  );
}
