import type { Metadata } from "next";
import Link from "next/link";
import { FileText } from "lucide-react";
import { Badge, EmptyState, Notice } from "@/components/ui";
import { pageOf, param, type AdminSearchParams } from "@/lib/admin";
import { requireAdmin } from "@/lib/auth";
import { getArea } from "@/lib/areas";
import { ADMIN_SLA_HOURS, AGENT_APPLICATION_STATUS, AGENT_TYPES, IDENTITY_STATUS, type AgentApplicationStatus, type AgentType, type IdentityStatus } from "@/lib/constants";
import { formatPhone, timeAgo } from "@/lib/format";
import { feeRate, payerText, plainFee } from "@/lib/fees";
import { AgentApplication, AgentProfile, Listing, User, type AgentApplicationDoc } from "@/lib/models";
import { ApplicationDecision } from "../agent-actions";
import { AdminHeader, Age, FilterBar, Pager } from "../admin-ui";

export const metadata: Metadata = { title: "Agent applications" };

export default async function AgentApplications({ searchParams }: { searchParams: AdminSearchParams }) {
  await requireAdmin();
  const sp = await searchParams;
  const { page, skip, limit } = pageOf(sp);
  const asked = param(sp, "status");
  const status = asked in AGENT_APPLICATION_STATUS ? (asked as AgentApplicationStatus) : "pending";

  const [docs, total] = await Promise.all([
    AgentApplication.find({ status })
      .sort({ submittedAt: status === "pending" ? 1 : -1 })
      .skip(skip)
      .limit(limit)
      .lean<AgentApplicationDoc[]>(),
    AgentApplication.countDocuments({ status }),
  ]);
  const ids = docs.map((d) => d.user);
  const [users, listings, earlier, profiles] = await Promise.all([
    User.find({ _id: { $in: ids } }).select("name phone status identity.status createdAt").lean(),
    Listing.aggregate<{ _id: unknown; n: number; rejected: number }>([
      { $match: { owner: { $in: ids } } },
      { $group: { _id: "$owner", n: { $sum: 1 }, rejected: { $sum: { $cond: [{ $eq: ["$status", "rejected"] }, 1, 0] } } } },
    ]),
    AgentApplication.aggregate<{ _id: unknown; n: number }>([{ $match: { user: { $in: ids }, status: "rejected" } }, { $group: { _id: "$user", n: { $sum: 1 } } }]),
    AgentProfile.find({ user: { $in: ids } }).select("user status statusReason").lean(),
  ]);
  const by = <T extends { _id: unknown }>(rows: T[]) => new Map(rows.map((r) => [String(r._id), r]));
  const uMap = by(users);
  const lMap = by(listings);
  const eMap = by(earlier);
  const pMap = new Map(profiles.map((p) => [String(p.user), p]));

  return (
    <>
      <AdminHeader
        title="Agent applications"
        subtitle={`Check the person, their documents and the areas before approving. Target: a decision within ${ADMIN_SLA_HOURS.agents} hours.`}
      />
      <FilterBar
        action="/admin/agent-applications"
        selects={[{ name: "status", label: "Status", value: status, options: Object.entries(AGENT_APPLICATION_STATUS).map(([value, label]) => ({ value, label })) }]}
      />
      {docs.length === 0 ? (
        <EmptyState className="mt-6" title={status === "pending" ? "No applications waiting" : "Nothing here"} />
      ) : (
        <ul className="mt-5 space-y-3">
          {docs.map((a) => {
            const uid = String(a.user);
            const u = uMap.get(uid);
            const idStatus = (u?.identity?.status ?? "none") as IdentityStatus;
            const own = lMap.get(uid);
            const refused = eMap.get(uid)?.n ?? 0;
            const profile = pMap.get(uid);
            const fee = plainFee(a.proposedFee);
            return (
              <li key={String(a._id)} className="card p-5">
                <div className="flex flex-wrap items-center gap-2">
                  {status === "pending" && <Age since={a.submittedAt} slaHours={ADMIN_SLA_HOURS.agents} />}
                  <Badge>{AGENT_TYPES[a.type as AgentType]}</Badge>
                  <Badge tone={idStatus === "verified" ? "brand" : "amber"}>National ID: {IDENTITY_STATUS[idStatus]}</Badge>
                  {u?.status === "suspended" && <Badge tone="red">Account suspended</Badge>}
                </div>
                <h2 className="mt-2 text-lg font-semibold text-ink-900">{a.displayName}</h2>
                <p className="text-sm text-ink-500">
                  <Link href={`/admin/users/${uid}`} className="font-medium text-ink-800 hover:underline">
                    {u?.name || "Unnamed"}
                  </Link>{" "}
                  · {u ? formatPhone(u.phone) : "?"} · joined {u ? timeAgo(u.createdAt) : "?"} · sent {timeAgo(a.submittedAt)}
                  {own ? ` · ${own.n} own listing${own.n === 1 ? "" : "s"}` : ""}
                  {!!own?.rejected && <span className="font-medium text-red-700"> · {own.rejected} rejected</span>}
                  {refused > 0 && <span className="font-medium text-red-700"> · refused {refused} time{refused === 1 ? "" : "s"} before</span>}
                  {profile?.status === "revoked" && <span className="font-medium text-red-700"> · approval withdrawn before: {profile.statusReason}</span>}
                </p>

                <dl className="mt-3 text-sm">
                  <div className="kv">
                    <dt>Areas</dt>
                    <dd>{a.areas.map((s) => getArea(s)?.name ?? s).join(", ")}</dd>
                  </div>
                  {fee && (
                    <div className="kv">
                      <dt>Usual charge</dt>
                      <dd>
                        {feeRate(fee)}, {payerText(fee)}
                      </dd>
                    </div>
                  )}
                  <div className="kv">
                    <dt>Experience</dt>
                    <dd>{a.experienceYears ? `${a.experienceYears} year${a.experienceYears === 1 ? "" : "s"}` : "New to this"}</dd>
                  </div>
                  <div className="kv">
                    <dt>Office</dt>
                    <dd>{a.officeAddress || "None given"}</dd>
                  </div>
                  <div className="kv">
                    <dt>Trade licence</dt>
                    <dd>{a.tradeLicenceNo || "None given"}</dd>
                  </div>
                </dl>
                <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-ink-700">{a.about}</p>
                {a.documents.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {a.documents.map((d, i) => (
                      <a key={d} href={`/api/media/${d}`} target="_blank" rel="noreferrer" className="chip">
                        <FileText className="h-3.5 w-3.5" /> Document {i + 1}
                      </a>
                    ))}
                  </div>
                )}

                {status === "pending" ? (
                  <ApplicationDecision key={String(a._id)} id={String(a._id)} name={a.displayName} areas={[...a.areas]} verified={idStatus === "verified"} />
                ) : (
                  a.note && (
                    <Notice className="mt-4" tone="neutral">
                      {a.note}
                    </Notice>
                  )
                )}
              </li>
            );
          })}
        </ul>
      )}
      <Pager page={page} total={total} basePath="/admin/agent-applications" params={{ status: asked }} />
    </>
  );
}
