import type { Metadata } from "next";
import Link from "next/link";
import { Badge, EmptyState, Notice, StatusDot } from "@/components/ui";
import { escapeRegex, pageOf, param, type AdminSearchParams } from "@/lib/admin";
import { requireAdmin } from "@/lib/auth";
import { getArea } from "@/lib/areas";
import { AGENT_STATUS, AGENT_TYPES, type AgentStatus, type AgentType } from "@/lib/constants";
import { formatDate, formatPhone, normalizePhone } from "@/lib/format";
import type { MongoQuery } from "@/lib/listings";
import { AgentProfile, Listing, Mandate, Report, Settlement, User, type AgentProfileDoc } from "@/lib/models";
import { AgentControls } from "../agent-actions";
import { AdminHeader, FilterBar, Pager } from "../admin-ui";

export const metadata: Metadata = { title: "Agents" };

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

export default async function AdminAgents({ searchParams }: { searchParams: AdminSearchParams }) {
  await requireAdmin();
  const sp = await searchParams;
  const { page, skip, limit } = pageOf(sp);
  const q = param(sp, "q");
  const status = param(sp, "status");
  const asking = param(sp, "asking");
  const id = param(sp, "id");

  const filter: MongoQuery = {};
  if (status in AGENT_STATUS) filter.status = status;
  if (asking === "1") filter["areaRequest.areas.0"] = { $exists: true };
  if (/^[a-f0-9]{24}$/.test(id)) filter.user = id;
  if (q) {
    const phone = normalizePhone(q);
    if (phone) {
      const u = await User.findOne({ phone }).select("_id").lean();
      filter.user = u?._id ?? null;
    } else filter.displayName = new RegExp(escapeRegex(q), "i");
  }

  const [docs, total, requests] = await Promise.all([
    AgentProfile.find(filter).sort({ approvedAt: -1 }).skip(skip).limit(limit).lean<AgentProfileDoc[]>(),
    AgentProfile.countDocuments(filter),
    AgentProfile.countDocuments({ "areaRequest.areas.0": { $exists: true }, status: { $ne: "revoked" } }),
  ]);
  const ids = docs.map((d) => d.user);
  const listings = await Listing.find({ agent: { $in: ids } }).select("agent status").lean();
  const [users, mandates, charges, reports] = await Promise.all([
    User.find({ _id: { $in: ids } }).select("name phone status").lean(),
    Mandate.aggregate<{ _id: { agent: unknown; status: string }; n: number }>([{ $match: { agent: { $in: ids } } }, { $group: { _id: { agent: "$agent", status: "$status" }, n: { $sum: 1 } } }]),
    Settlement.aggregate<{ _id: { agent: unknown; status: string }; n: number }>([{ $match: { agent: { $in: ids } } }, { $group: { _id: { agent: "$agent", status: "$status" }, n: { $sum: 1 } } }]),
    Report.aggregate<{ _id: unknown; n: number }>([{ $match: { listing: { $in: listings.map((l) => l._id) }, status: { $ne: "dismissed" } } }, { $group: { _id: "$listing", n: { $sum: 1 } } }]),
  ]);
  const uMap = new Map(users.map((u) => [String(u._id), u]));
  const agentOfListing = new Map(listings.map((l) => [String(l._id), String(l.agent)]));
  const countIn = (rows: { _id: { agent: unknown; status: string }; n: number }[], agent: string, statuses?: string[]) =>
    rows.filter((r) => String(r._id.agent) === agent && (!statuses || statuses.includes(r._id.status))).reduce((s, r) => s + r.n, 0);

  return (
    <>
      <AdminHeader title="Agents" subtitle="Approved agents, their areas and record. Suspending an agent pauses their listings; their tenant and owner accounts are separate and keep working." />
      {requests > 0 && asking !== "1" && (
        <Notice className="mt-5" tone="amber">
          <Link href="/admin/agents?asking=1" className="font-medium underline">
            {requests} agent{requests === 1 ? " is" : "s are"} asking for more areas
          </Link>
        </Notice>
      )}
      <FilterBar
        action="/admin/agents"
        q={q}
        placeholder="Agent name or phone number"
        selects={[
          { name: "status", label: "Status", value: status, options: [{ value: "", label: "Any status" }, ...Object.entries(AGENT_STATUS).map(([value, label]) => ({ value, label }))] },
          { name: "asking", label: "Area requests", value: asking, options: [{ value: "", label: "All agents" }, { value: "1", label: "Asking for areas" }] },
        ]}
      />
      {docs.length === 0 ? (
        <EmptyState className="mt-6" title="No agents match" />
      ) : (
        <ul className="mt-5 space-y-3">
          {docs.map((p) => {
            const uid = String(p.user);
            const u = uMap.get(uid);
            const live = listings.filter((l) => String(l.agent) === uid && l.status === "live").length;
            const complaints = reports.filter((r) => agentOfListing.get(String(r._id)) === uid).reduce((s, r) => s + r.n, 0);
            const declined = countIn(mandates, uid, ["declined"]);
            const disputed = countIn(charges, uid, ["disputed"]);
            return (
              <li key={String(p._id)} className="card p-5">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-lg font-semibold text-ink-900">{p.displayName}</h2>
                  <StatusDot tone={p.status === "active" ? "brand" : p.status === "suspended" ? "amber" : "red"}>{AGENT_STATUS[p.status as AgentStatus]}</StatusDot>
                  <Badge>{AGENT_TYPES[p.type as AgentType]}</Badge>
                  {u?.status === "suspended" && <Badge tone="red">Account suspended</Badge>}
                </div>
                <p className="text-sm text-ink-500">
                  <Link href={`/admin/users/${uid}`} className="font-medium text-ink-800 hover:underline">
                    {u?.name || "Unnamed"}
                  </Link>{" "}
                  · {u ? formatPhone(u.phone) : "?"} · approved {formatDate(p.approvedAt ?? p.createdAt)} ·{" "}
                  <Link href={`/agents/${uid}`} target="_blank" className="hover:underline">
                    public profile
                  </Link>
                </p>
                <p className="mt-2 text-sm text-ink-700">{p.areas.map((s) => getArea(s)?.name ?? s).join(", ") || "No areas"}</p>
                <p className="num mt-1 text-[13px] text-ink-500">
                  {live} live listing{live === 1 ? "" : "s"} · {plural(countIn(mandates, uid, ["active"]), "owner")} confirmed · {countIn(mandates, uid, ["pending"])} waiting · {plural(countIn(charges, uid), "charge")}
                  {declined > 0 && <span className="font-medium text-red-700"> · {declined} refused by owners</span>}
                  {complaints > 0 && <span className="font-medium text-red-700"> · {plural(complaints, "report")} on their listings</span>}
                  {disputed > 0 && <span className="font-medium text-red-700"> · {plural(disputed, "disputed charge")}</span>}
                </p>
                {p.status !== "active" && p.statusReason && <p className="mt-2 text-sm text-red-700">{p.statusReason}</p>}
                <AgentControls
                  key={`${p.status}-${p.areas.join()}`}
                  userId={uid}
                  name={p.displayName}
                  status={p.status}
                  areas={[...p.areas]}
                  requested={[...(p.areaRequest?.areas ?? [])].filter((a) => !p.areas.includes(a))}
                />
              </li>
            );
          })}
        </ul>
      )}
      <Pager page={page} total={total} basePath="/admin/agents" params={{ q, status, asking }} />
    </>
  );
}
