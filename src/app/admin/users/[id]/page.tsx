import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { isValidObjectId } from "mongoose";
import { ArrowLeft, ShieldAlert } from "lucide-react";
import { Avatar, Badge, Notice, StatusDot } from "@/components/ui";
import { requireAdmin } from "@/lib/auth";
import { ADMIN_ACTIONS, AGENT_STATUS, IDENTITY_STATUS, LISTING_STATUS, type AdminActionKey, type AgentStatus, type IdentityStatus, type ListingStatus } from "@/lib/constants";
import { formatBDT, formatDate, formatPhone, timeAgo } from "@/lib/format";
import { AdminAction, AgentProfile, Conversation, Listing, Message, Report, Review, Subscription, Tenancy, User, Viewing } from "@/lib/models";
import { ListingModeration, UserModeration } from "../../actions";
import { DataTable, StatTile, td, th } from "../../admin-ui";

export const metadata: Metadata = { title: "Member" };

export default async function AdminUser({ params }: { params: Promise<{ id: string }> }) {
  const admin = await requireAdmin();
  const { id } = await params;
  if (!isValidObjectId(id)) notFound();
  const user = await User.findById(id).lean();
  if (!user) notFound();

  // Listings they answer for: their own, and any they manage as an agent.
  const theirs = { $or: [{ owner: user._id }, { agent: user._id }] };
  const listingIds = (await Listing.find(theirs).select("_id").lean()).map((l) => l._id);
  const agent = await AgentProfile.findOne({ user: user._id }).select("displayName status areas").lean();
  const [listings, leadsAsTenant, leadsAsOwner, viewings, tenancies, reportsFiled, reportsAgainst, flagged, reviews, plus, history] = await Promise.all([
    Listing.find(theirs).sort({ updatedAt: -1 }).limit(50).select("title status rent area owner agent moderation.hold updatedAt").lean(),
    Conversation.countDocuments({ tenant: user._id }),
    Conversation.countDocuments({ $or: [{ landlord: user._id, agent: null }, { agent: user._id }] }),
    Viewing.countDocuments({ $or: [{ tenant: user._id }, { landlord: user._id, agent: null }, { agent: user._id }] }),
    Tenancy.aggregate<{ _id: string; n: number }>([
      { $match: { $or: [{ tenant: user._id }, { landlord: user._id }] } },
      { $group: { _id: { $cond: [{ $eq: ["$tenant", user._id] }, "tenant", "landlord"] }, n: { $sum: 1 } } },
    ]),
    Report.aggregate<{ _id: string; n: number }>([{ $match: { reporter: user._id } }, { $group: { _id: "$status", n: { $sum: 1 } } }]),
    Report.aggregate<{ _id: string; n: number }>([{ $match: { listing: { $in: listingIds } } }, { $group: { _id: "$status", n: { $sum: 1 } } }]),
    Message.aggregate<{ _id: string | null; n: number }>([{ $match: { sender: user._id, flagged: true } }, { $group: { _id: "$flagReview.outcome", n: { $sum: 1 } } }]),
    Review.aggregate<{ _id: string; n: number; avg: number }>([
      { $match: { reviewee: user._id, status: "published" } },
      { $group: { _id: "$revieweeRole", n: { $sum: 1 }, avg: { $avg: "$rating" } } },
    ]),
    Subscription.find({ user: user._id }).sort({ createdAt: -1 }).limit(5).select("plan amount status endsAt createdAt").lean(),
    AdminAction.find({ subject: user._id }).sort({ createdAt: -1 }).limit(30).lean(),
  ]);
  const admins = new Map(
    (await User.find({ _id: { $in: [...history.map((h) => h.admin), user.suspension?.by].filter(Boolean) } }).select("name phone").lean()).map((a) => [String(a._id), a.name || a.phone]),
  );
  const sum = (rows: { _id: unknown; n: number }[], key?: unknown) => rows.filter((r) => key === undefined || r._id === key).reduce((s, r) => s + r.n, 0);
  const isAdminUser = user.roles.includes("admin");
  const isSelf = String(user._id) === String(admin._id);
  const suspended = user.status === "suspended";
  const name = user.name || formatPhone(user.phone);

  return (
    <>
      <Link href="/admin/users" className="inline-flex items-center gap-1.5 text-[13px] font-medium text-ink-500 hover:text-ink-900">
        <ArrowLeft className="h-4 w-4" /> Users
      </Link>
      <div className="mt-3 flex flex-col gap-4 border-b border-ink-200 pb-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-4">
          <Avatar name={user.name} className="h-12 w-12 text-base" />
          <div className="min-w-0">
            <h1 className="flex flex-wrap items-center gap-2 text-2xl font-semibold tracking-[-0.02em] text-ink-900">
              {user.name || "No name yet"}
              {suspended && <Badge tone="red">Suspended</Badge>}
              {isAdminUser && <Badge tone="dark">Admin</Badge>}
            </h1>
            <p className="num mt-0.5 text-sm text-ink-500">
              {formatPhone(user.phone)} · joined {formatDate(user.createdAt)} · last seen {user.lastSeenAt ? timeAgo(user.lastSeenAt) : "never"}
            </p>
          </div>
        </div>
        {!isAdminUser && !isSelf && <UserModeration userId={String(user._id)} name={name} suspended={suspended} />}
      </div>

      {suspended && (
        <Notice className="mt-5" tone="red" icon={<ShieldAlert className="h-4 w-4" />} title={`Suspended ${user.suspension?.at ? timeAgo(user.suspension.at) : ""}${user.suspension?.by ? ` by ${admins.get(String(user.suspension.by)) ?? "an admin"}` : ""}`}>
          {user.suspension?.reason || "No reason recorded."}
        </Notice>
      )}
      {isAdminUser && (
        <Notice className="mt-5" tone="neutral">
          Admin accounts are admin-only and cannot be suspended here. Admin access comes from the ADMIN_PHONES setting and the admin role.
        </Notice>
      )}

      <div className="mt-6 grid gap-8 xl:grid-cols-[minmax(0,1fr)_300px]">
        <div className="min-w-0 space-y-8">
          <section>
            <h2 className="text-[15px] font-semibold text-ink-900">Activity</h2>
            <div className="mt-3 grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-ink-200 bg-ink-200 sm:grid-cols-4">
              <StatTile label="Enquiries sent" value={leadsAsTenant} />
              <StatTile label="Enquiries received" value={leadsAsOwner} />
              <StatTile label="Viewings" value={viewings} />
              <StatTile label="Tenancies" value={sum(tenancies)} detail={`${sum(tenancies, "tenant")} as tenant · ${sum(tenancies, "landlord")} as owner`} />
              <StatTile label="Reports on their listings" value={sum(reportsAgainst)} detail={`${sum(reportsAgainst, "open")} open · ${sum(reportsAgainst, "actioned")} upheld`} />
              <StatTile label="Reports they filed" value={sum(reportsFiled)} detail={`${sum(reportsFiled, "dismissed")} dismissed`} />
              <StatTile label="Flagged messages" value={sum(flagged)} detail={`${sum(flagged, "confirmed")} confirmed · ${sum(flagged, null)} waiting`} />
              <StatTile
                label="Reviews received"
                value={sum(reviews)}
                detail={reviews.length ? reviews.map((r) => `${r.avg.toFixed(1)}★ as ${r._id === "landlord" ? "owner" : "tenant"}`).join(" · ") : "None yet"}
              />
            </div>
          </section>

          <section>
            <h2 className="text-[15px] font-semibold text-ink-900">Listings</h2>
            {listings.length === 0 ? (
              <p className="mt-3 text-sm text-ink-500">No listings.</p>
            ) : (
              <DataTable
                head={
                  <tr>
                    <th className={th}>Listing</th>
                    <th className={`${th} text-right`}>Rent</th>
                    <th className={th}>Status</th>
                    <th className={th}>Updated</th>
                    <th className={`${th} text-right`}>Actions</th>
                  </tr>
                }
              >
                {listings.map((l) => (
                  <tr key={String(l._id)}>
                    <td className={`${td} max-w-xs`}>
                      <Link href={`/listings/${l._id}`} target="_blank" className="line-clamp-1 font-medium text-ink-900 hover:text-brand-800">
                        {l.title}
                      </Link>
                      {l.agent && <div className="text-[11px] text-ink-500">{String(l.agent) === id ? "Manages as agent" : "Managed by an agent"}</div>}
                    </td>
                    <td className={`${td} num text-right`}>{formatBDT(l.rent)}</td>
                    <td className={td}>
                      <StatusDot tone={l.status === "live" ? "brand" : l.status === "rejected" ? "red" : l.status === "pending" ? "amber" : "neutral"}>
                        {LISTING_STATUS[l.status as ListingStatus]}
                      </StatusDot>
                      {l.moderation?.hold && <div className="mt-0.5 text-[11px] font-medium text-red-700">{l.moderation.hold === "admin" ? "Held by ToLet Dhaka" : l.moderation.hold === "suspension" ? "Held: account suspended" : l.moderation.hold === "mandate" ? "Held: no owner permission" : "Held: agent paused"}</div>}
                    </td>
                    <td className={`${td} whitespace-nowrap text-ink-500`}>{timeAgo(l.updatedAt)}</td>
                    <td className={`${td} text-right`}>
                      <ListingModeration listingId={String(l._id)} title={l.title} status={l.status} held={l.moderation?.hold === "admin"} />
                    </td>
                  </tr>
                ))}
              </DataTable>
            )}
          </section>

          <section>
            <h2 className="text-[15px] font-semibold text-ink-900">Admin history</h2>
            {history.length === 0 ? (
              <p className="mt-3 text-sm text-ink-500">No admin decisions about this member.</p>
            ) : (
              <ol className="mt-3 divide-y divide-ink-100 rounded-xl border border-ink-200 bg-white">
                {history.map((h) => (
                  <li key={String(h._id)} className="flex items-start justify-between gap-4 px-4 py-2.5 text-sm">
                    <div className="min-w-0">
                      <span className="font-medium text-ink-900">{ADMIN_ACTIONS[h.action as AdminActionKey]}</span>
                      {h.targetType === "listing" && h.label && <span className="text-ink-600"> · {h.label}</span>}
                      <div className="text-xs text-ink-500">
                        {admins.get(String(h.admin)) ?? "Admin"}
                        {h.note ? ` · “${h.note}”` : ""}
                      </div>
                    </div>
                    <span className="shrink-0 text-xs text-ink-500" title={h.createdAt.toISOString()}>
                      {timeAgo(h.createdAt)}
                    </span>
                  </li>
                ))}
              </ol>
            )}
          </section>
        </div>

        <aside className="space-y-6">
          <section className="card p-4">
            <h2 className="text-[13px] font-semibold text-ink-900">Profile</h2>
            <dl className="mt-1 text-sm">
              <div className="kv">
                <dt>Accounts</dt>
                <dd>{isAdminUser ? "Admin only" : ["Tenant", user.roles.includes("landlord") && "owner", user.roles.includes("agent") && "agent"].filter(Boolean).join(", ")}</dd>
              </div>
              {!isAdminUser && (
                <div className="kv">
                  <dt>Working in</dt>
                  <dd>{user.activeRole === "landlord" ? "Owner account" : user.activeRole === "agent" ? "Agent account" : "Tenant account"}</dd>
                </div>
              )}
              <div className="kv">
                <dt>Phone</dt>
                <dd>{user.phoneVerifiedAt ? `Verified ${formatDate(user.phoneVerifiedAt)}` : "Not verified"}</dd>
              </div>
              <div className="kv">
                <dt>National ID</dt>
                <dd>
                  {IDENTITY_STATUS[(user.identity?.status ?? "none") as IdentityStatus]}
                  {user.identity?.status === "pending" && (
                    <Link href="/admin/identity" className="ml-1 text-brand-700 hover:underline">
                      Review
                    </Link>
                  )}
                </dd>
              </div>
              {user.identity?.nidLast4 && (
                <div className="kv">
                  <dt>NID ends</dt>
                  <dd className="num font-mono">{user.identity.nidLast4}</dd>
                </div>
              )}
              {agent && (
                <div className="kv">
                  <dt>Agent</dt>
                  <dd>
                    <Link href={`/admin/agents?id=${id}`} className="text-brand-700 hover:underline">
                      {agent.displayName}
                    </Link>{" "}
                    · {AGENT_STATUS[agent.status as AgentStatus]}
                  </dd>
                </div>
              )}
            </dl>
          </section>
          <section className="card p-4">
            <h2 className="text-[13px] font-semibold text-ink-900">ToLet Plus</h2>
            {plus.length === 0 ? (
              <p className="mt-2 text-sm text-ink-500">Never subscribed.</p>
            ) : (
              <ul className="mt-2 space-y-1.5 text-sm">
                {plus.map((s) => (
                  <li key={String(s._id)} className="flex justify-between gap-3">
                    <span className="text-ink-700">{s.plan === "landlord_plus" ? "Owner plan" : "Tenant plan"}</span>
                    <span className="num text-ink-500">
                      {formatBDT(s.amount)} · {s.endsAt > new Date() && s.status === "active" ? `until ${formatDate(s.endsAt)}` : "ended"}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </aside>
      </div>
    </>
  );
}
