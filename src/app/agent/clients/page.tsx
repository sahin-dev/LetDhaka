import type { Metadata } from "next";
import Link from "next/link";
import { EmptyState, PageHeader, StatusDot, cn } from "@/components/ui";
import { requireAgent } from "@/lib/agent-page";
import { ELIGIBILITY, LEAD_STATUS, MANDATE_STATUS, type Eligibility, type LeadStatus, type MandateStatus } from "@/lib/constants";
import { formatPhone, timeAgo } from "@/lib/format";
import { Conversation, Listing, Mandate, User } from "@/lib/models";
import { LeadCard } from "./lead-card";

export const metadata: Metadata = { title: "Clients and owners" };

export default async function AgentClientsPage({ searchParams }: PageProps<"/agent/clients">) {
  const { user } = await requireAgent("/agent/clients");
  const sp = await searchParams;
  const stage = typeof sp.stage === "string" && sp.stage in LEAD_STATUS ? (sp.stage as LeadStatus) : null;
  const [convos, mandates] = await Promise.all([
    Conversation.find({ agent: user._id }).sort({ lastMessageAt: -1 }).limit(300).lean(),
    Mandate.find({ agent: user._id, open: true }).sort({ createdAt: -1 }).limit(200).lean(),
  ]);
  const [people, listings] = await Promise.all([
    User.find({ _id: { $in: [...convos.map((c) => c.tenant), ...mandates.map((m) => m.owner)] } }).select("name phone").lean(),
    Listing.find({ _id: { $in: [...convos.map((c) => c.listing), ...mandates.map((m) => m.listing)] } }).select("title status").lean(),
  ]);
  const person = new Map(people.map((p) => [String(p._id), p]));
  const home = new Map(listings.map((l) => [String(l._id), l]));
  const shown = stage ? convos.filter((c) => c.status === stage) : convos;

  // Owners are grouped by person; the agent already has the number they entered.
  const owners = new Map<string, typeof mandates>();
  for (const m of mandates) owners.set(String(m.owner), [...(owners.get(String(m.owner)) ?? []), m]);

  const tab = (label: string, count: number, key: LeadStatus | null) => (
    <Link key={label} href={key ? `/agent/clients?stage=${key}` : "/agent/clients"} className={cn("chip", stage === key && "!border-ink-900 !bg-ink-900 !text-white")}>
      {label} <span className="num">{count}</span>
    </Link>
  );

  return (
    <div className="container-page max-w-4xl py-10">
      <PageHeader title="Clients and owners" subtitle="Tenants who contacted you, by stage, and the owners you act for." />

      <h2 className="mt-8 text-[15px] font-semibold text-ink-900">Tenant enquiries</h2>
      <nav className="mt-3 flex flex-wrap gap-2" aria-label="Stage">
        {tab("All", convos.length, null)}
        {(Object.keys(LEAD_STATUS) as LeadStatus[]).map((k) => tab(LEAD_STATUS[k], convos.filter((c) => c.status === k).length, k))}
      </nav>
      {shown.length === 0 ? (
        <EmptyState className="mt-4" title="No enquiries here" body="Tenants who message you about a listing appear in this list." />
      ) : (
        <ul className="mt-4 divide-y divide-ink-100 rounded-xl border border-ink-200 bg-white">
          {shown.map((c) => {
            const f = c.leadForm;
            const details = [
              f?.householdType ? ELIGIBILITY[f.householdType as Eligibility] : "",
              f?.members ? `${f.members} ${f.members === 1 ? "person" : "people"}` : "",
              f?.occupation ?? "",
            ]
              .filter(Boolean)
              .join(" · ");
            return (
              <LeadCard
                key={String(c._id)}
                lead={{
                  id: String(c._id),
                  tenant: person.get(String(c.tenant))?.name || "Tenant",
                  home: home.get(String(c.listing))?.title ?? "Listing removed",
                  details,
                  status: c.status as LeadStatus,
                  note: c.note ?? "",
                  when: timeAgo(c.lastMessageAt),
                  unread: c.unreadLandlord,
                }}
              />
            );
          })}
        </ul>
      )}

      <h2 className="mt-12 text-[15px] font-semibold text-ink-900">Owners you act for</h2>
      {owners.size === 0 ? (
        <EmptyState className="mt-3" title="No owners yet" body="An owner appears here when you list a home for them." />
      ) : (
        <ul className="mt-3 divide-y divide-ink-100 rounded-xl border border-ink-200 bg-white">
          {[...owners].map(([ownerId, rows]) => {
            const p = person.get(ownerId);
            return (
              <li key={ownerId} className="p-5">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="font-medium text-ink-900">{rows[0].ownerName || p?.name || "Owner"}</span>
                  {p && (
                    <a href={`tel:${p.phone}`} className="link num text-[13px]">
                      {formatPhone(p.phone)}
                    </a>
                  )}
                </div>
                <ul className="mt-2 space-y-1.5">
                  {rows.map((m) => (
                    <li key={String(m._id)} className="flex flex-wrap items-center justify-between gap-2 text-[13px]">
                      <Link href={`/listings/${m.listing}`} className="min-w-0 truncate text-ink-700 hover:underline">
                        {home.get(String(m.listing))?.title ?? "Listing removed"}
                      </Link>
                      <StatusDot tone={m.status === "active" ? "brand" : "amber"}>{MANDATE_STATUS[m.status as MandateStatus]}</StatusDot>
                    </li>
                  ))}
                </ul>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
