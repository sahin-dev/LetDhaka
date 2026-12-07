import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { MetricRow } from "@/components/metric";
import { Avatar, ButtonLink, EmptyState, PageHeader, StatusDot } from "@/components/ui";
import { requireAgent } from "@/lib/agent-page";
import { getArea } from "@/lib/areas";
import { LEAD_STATUS, type LeadStatus } from "@/lib/constants";
import { formatBDT, formatDateTime, timeAgo } from "@/lib/format";
import { expireStale } from "@/lib/listings";
import { Agreement, Conversation, Listing, Mandate, Settlement, User, Viewing, type ListingDoc, type SettlementPayment } from "@/lib/models";
import { paidTotal } from "@/lib/settlements";
import { AgentListingRows } from "./listings/rows";

export const metadata: Metadata = { title: "Agent dashboard" };

type Todo = { key: string; tone: "amber" | "brand" | "red" | "neutral"; title: string; detail: string; href: string; cta: string };

export default async function AgentDashboardPage() {
  const { user, profile } = await requireAgent("/agent");
  await expireStale();
  const now = new Date();
  const [docs, leads, requests, agreements, charges, waiting] = await Promise.all([
    Listing.find({ agent: user._id }).sort({ updatedAt: -1 }).limit(200).lean<ListingDoc[]>(),
    Conversation.find({ agent: user._id }).sort({ lastMessageAt: -1 }).limit(6).lean(),
    Viewing.find({ agent: user._id, status: "requested", proposedBy: "tenant", endsAt: { $gt: now } }).sort({ startsAt: 1 }).limit(20).lean(),
    Agreement.find({ agent: user._id, status: { $in: ["draft", "sent", "changes_requested", "signing"] } }).sort({ updatedAt: -1 }).select("number status listing terms.tenantName").lean(),
    Settlement.find({ agent: user._id, status: { $in: ["due", "part_paid", "disputed"] } }).sort({ createdAt: 1 }),
    Mandate.countDocuments({ agent: user._id, status: "pending", open: true }),
  ]);
  const titles = new Map(docs.map((d) => [String(d._id), d.title]));
  const users = await User.find({ _id: { $in: [...leads.map((l) => l.tenant), ...requests.map((r) => r.tenant)] } }).select("name").lean();
  const names = new Map(users.map((u) => [String(u._id), u.name || "Tenant"]));
  const due = charges.filter((s) => s.status !== "disputed").reduce((n, s) => n + s.amount - paidTotal(s), 0);

  const todos: Todo[] = [];
  for (const r of requests.slice(0, 5)) {
    todos.push({ key: `v${r._id}`, tone: "amber", title: `${names.get(String(r.tenant)) ?? "A tenant"} wants a visit`, detail: `${formatDateTime(r.startsAt)} · ${titles.get(String(r.listing)) ?? ""}`, href: "/viewings", cta: "Reply" });
  }
  for (const s of charges) {
    if (s.payments.some((p: SettlementPayment) => p.status === "reported") && s.status !== "disputed") {
      todos.push({ key: `p${s._id}`, tone: "red", title: "A payment is waiting for you to confirm", detail: `Charge ${s.number}`, href: `/settlements/${s._id}`, cta: "Check" });
    }
    if (s.status === "disputed") todos.push({ key: `d${s._id}`, tone: "neutral", title: `Charge ${s.number} is disputed`, detail: "ToLet Dhaka is reviewing it.", href: `/settlements/${s._id}`, cta: "View" });
  }
  for (const a of agreements.filter((x) => x.status === "changes_requested")) {
    todos.push({ key: `a${a._id}`, tone: "amber", title: `${a.terms?.tenantName || "The tenant"} asked for changes`, detail: `Agreement ${a.number}`, href: `/agreements/${a._id}`, cta: "Review" });
  }
  for (const d of docs.filter((x) => x.status === "rejected" && x.moderation?.hold !== "mandate")) {
    todos.push({ key: `r${d._id}`, tone: "red", title: "A listing was not approved", detail: d.title, href: `/agent/listings/${d._id}/edit`, cta: "Fix" });
  }

  return (
    <div className="container-page py-10">
      <PageHeader
        eyebrow={`${profile.displayName} · approved agent`}
        title="Agent dashboard"
        subtitle={`Your areas: ${(profile.areas as string[]).map((a) => getArea(a)?.name ?? a).join(", ") || "none at present"}`}
        actions={
          <>
            <ButtonLink href="/agreements/new" variant="secondary">
              Prepare an agreement
            </ButtonLink>
            <ButtonLink href="/agent/listings/new" variant="dark">
              List a home
            </ButtonLink>
          </>
        }
      />

      <div className="mt-6">
        <MetricRow
          items={[
            { label: "Live listings", value: docs.filter((d) => d.status === "live").length, href: "/agent/listings" },
            { label: "Waiting for owners", value: waiting, warn: waiting > 0 },
            { label: "Viewing requests", value: requests.length, warn: requests.length > 0, href: "/viewings" },
            { label: "Charges still to collect", value: formatBDT(due), href: "/agent/earnings" },
          ]}
        />
      </div>

      <div className="mt-10 grid gap-10 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-12">
          {todos.length > 0 && (
            <section>
              <h2 className="mb-3 text-[15px] font-semibold text-ink-900">Needs your attention</h2>
              <ul className="divide-y divide-ink-100 rounded-xl border border-ink-200 bg-white">
                {todos.slice(0, 8).map((t) => (
                  <li key={t.key}>
                    <Link href={t.href} className="group flex items-center gap-4 px-5 py-3.5 transition-colors hover:bg-ink-50">
                      <StatusDot tone={t.tone}>{""}</StatusDot>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium text-ink-900">{t.title}</span>
                        <span className="block truncate text-[13px] text-ink-500">{t.detail}</span>
                      </span>
                      <span className="inline-flex shrink-0 items-center gap-1 text-[13px] font-medium text-ink-700 group-hover:text-ink-900">
                        {t.cta} <ArrowRight className="h-3.5 w-3.5" />
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section>
            <div className="mb-3 flex items-baseline justify-between gap-4">
              <h2 className="text-[15px] font-semibold text-ink-900">Listings</h2>
              <Link href="/agent/listings" className="link text-[13px]">
                All {docs.length}
              </Link>
            </div>
            {docs.length ? (
              <AgentListingRows agentId={user._id} docs={docs.slice(0, 5)} />
            ) : (
              <EmptyState title="List your first home" body="Choose a home in one of your areas. The owner confirms before it goes live." action={<ButtonLink href="/agent/listings/new">List a home</ButtonLink>} />
            )}
          </section>
        </div>

        <aside className="space-y-8">
          <section>
            <div className="mb-3 flex items-baseline justify-between">
              <h2 className="text-[15px] font-semibold text-ink-900">Recent enquiries</h2>
              <Link href="/agent/clients" className="link text-[13px]">
                Pipeline
              </Link>
            </div>
            {leads.length === 0 ? (
              <p className="rounded-xl border border-dashed border-ink-300 px-5 py-6 text-center text-[13px] text-ink-500">Messages from tenants appear here.</p>
            ) : (
              <ul className="divide-y divide-ink-100 rounded-xl border border-ink-200 bg-white">
                {leads.map((c) => (
                  <li key={String(c._id)}>
                    <Link href={`/messages/${c._id}`} className="flex gap-3 px-4 py-3 transition-colors hover:bg-ink-50">
                      <Avatar name={names.get(String(c.tenant))} className="h-8 w-8 text-xs" />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="truncate text-sm font-medium text-ink-900">{names.get(String(c.tenant)) ?? "Tenant"}</span>
                          <span className="shrink-0 text-[11px] text-ink-500">{timeAgo(c.lastMessageAt)}</span>
                        </div>
                        <div className="truncate text-[12px] text-ink-500">
                          {LEAD_STATUS[c.status as LeadStatus]} · {titles.get(String(c.listing)) ?? "A home you no longer manage"}
                        </div>
                      </div>
                      {c.unreadLandlord > 0 && <span className="num mt-1 h-5 min-w-5 rounded-full bg-brand-700 px-1.5 text-center text-[11px] font-semibold leading-5 text-white">{c.unreadLandlord}</span>}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section>
            <div className="mb-3 flex items-baseline justify-between">
              <h2 className="text-[15px] font-semibold text-ink-900">Agreements in progress</h2>
              <Link href="/agreements" className="link text-[13px]">
                All
              </Link>
            </div>
            {agreements.length === 0 ? (
              <p className="rounded-xl border border-dashed border-ink-300 px-5 py-6 text-center text-[13px] text-ink-500">None right now.</p>
            ) : (
              <ul className="divide-y divide-ink-100 rounded-xl border border-ink-200 bg-white">
                {agreements.slice(0, 6).map((a) => (
                  <li key={String(a._id)}>
                    <Link href={`/agreements/${a._id}`} className="block px-4 py-3 transition-colors hover:bg-ink-50">
                      <div className="num font-mono text-[12px] text-ink-500">{a.number}</div>
                      <div className="truncate text-sm text-ink-900">{a.terms?.tenantName || "Tenant not chosen"}</div>
                      <div className="truncate text-[12px] text-ink-500">{titles.get(String(a.listing))}</div>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
}
