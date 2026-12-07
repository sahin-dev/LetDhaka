import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { VerificationBadges } from "@/components/party-card";
import { TenancyActions } from "@/components/tenancy-actions";
import { Avatar, ButtonLink, EmptyState, PageHeader, StatusDot } from "@/components/ui";
import { outstanding } from "@/lib/settlements";
import { requireMode } from "@/lib/auth";
import { AGREEMENT_STATUS, FREE_LISTING_LIMIT, LEAD_STATUS, type AgreementStatus, type LeadStatus } from "@/lib/constants";
import { formatBDT, formatDateTime, timeAgo } from "@/lib/format";
import { FLAG_LABELS, expireStale, toDTO } from "@/lib/listings";
import { Agreement, Conversation, Listing, Mandate, RentPayment, Settlement, Tenancy, User, Viewing, type ListingDoc, type TenancyDoc } from "@/lib/models";
import { periodLabel } from "@/lib/rent";
import { partyProfiles } from "@/lib/people";
import { addMonthsYmd, daysBetween, todayYmd, viewingQueues } from "@/lib/tenancy";
import { activeSubscription } from "@/lib/trust";
import { AgentHomes } from "./agent-homes";
import { ListingRow } from "./listing-row";

export const metadata: Metadata = { title: "Owner dashboard" };

const short = (ymd: string) => new Date(`${ymd}T06:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

export default async function DashboardPage() {
  const user = await requireMode("landlord", "/dashboard");
  await expireStale();
  const now = new Date();
  const [docs, leads, requests, agreements, tenancies, plus, reportedRent, asked, charges] = await Promise.all([
    Listing.find({ owner: user._id }).sort({ updatedAt: -1 }).lean<ListingDoc[]>(),
    Conversation.find({ landlord: user._id, agent: null }).sort({ lastMessageAt: -1 }).limit(6).lean(),
    Viewing.find({ landlord: user._id, agent: null, status: "requested", proposedBy: "tenant", endsAt: { $gt: now } }).sort({ startsAt: 1 }).lean(),
    // An agent's drafts are theirs until sent; the owner sees them from then on.
    Agreement.find({ landlord: user._id, $or: [{ agent: null, status: { $in: ["draft", "sent", "changes_requested", "signing"] } }, { status: { $in: ["sent", "changes_requested", "signing"] } }] })
      .sort({ updatedAt: -1 })
      .select("number status listing tenant agent terms.tenantName signatures.party updatedAt")
      .lean(),
    Tenancy.find({ landlord: user._id }).sort({ status: 1, startDate: -1 }).limit(50).lean<TenancyDoc[]>(),
    activeSubscription(user._id, "landlord_plus"),
    RentPayment.find({ landlord: user._id, status: "reported" }).sort({ createdAt: 1 }).limit(10).select("tenancy tenant period amount").lean(),
    Mandate.find({ owner: user._id, status: "pending", open: true }).select("listing").lean(),
    Settlement.find({ owner: user._id, status: { $in: ["due", "part_paid"] } }).limit(10).lean(),
  ]);
  const all = docs.map((d) => toDTO(d, { privileged: true }));
  const lMap = new Map(all.map((l) => [l.id, l]));
  // Homes an agent handles are shown separately: the owner does not run them.
  const listings = docs.filter((d) => !d.agent).map((d) => toDTO(d, { privileged: true }));
  const queues = await viewingQueues(docs.filter((d) => !d.agent).map((d) => d._id));
  const [tenantProfiles, leadUsers] = await Promise.all([
    partyProfiles(tenancies.map((t) => t.tenant), "tenant"),
    User.find({ _id: { $in: [...leads.map((l) => l.tenant), ...requests.map((r) => r.tenant)] } }).select("name").lean(),
  ]);
  const names = new Map(leadUsers.map((u) => [String(u._id), u.name || "Tenant"]));
  const today = todayYmd();

  const currentTenancies = tenancies.filter((t) => t.status !== "ended");
  const pastTenancies = tenancies.filter((t) => t.status === "ended").slice(0, 10);
  const tenancyByListing = new Map(currentTenancies.map((t) => [String(t.listing), t.status as "active" | "notice"]));

  const live = listings.filter((l) => l.status === "live").length;
  const active = listings.filter((l) => ["live", "pending"].includes(l.status)).length;
  const limit = Number(process.env.FREE_LISTING_LIMIT ?? FREE_LISTING_LIMIT);

  /* Things that are waiting on the owner, most urgent first. */
  type Todo = { key: string; tone: "amber" | "brand" | "red" | "neutral"; title: string; detail: string; href: string; cta: string };
  const todos: Todo[] = [];
  for (const m of asked) {
    todos.push({ key: `m${m._id}`, tone: "red", title: "An agent asks to manage your home", detail: lMap.get(String(m.listing))?.title ?? "", href: `/mandates/${m._id}`, cta: "Answer" });
  }
  for (const s of charges) {
    const due = outstanding(s, "owner", true);
    if (due) todos.push({ key: `s${s._id}`, tone: "amber", title: `${formatBDT(due)} of an agent’s charge is yours to pay`, detail: `Charge ${s.number}`, href: `/settlements/${s._id}`, cta: "View" });
  }
  for (const r of requests.slice(0, 5)) {
    todos.push({
      key: `v${r._id}`,
      tone: "amber",
      title: `${names.get(String(r.tenant)) ?? "A tenant"} wants a visit`,
      detail: `${formatDateTime(r.startsAt)} · ${lMap.get(String(r.listing))?.title ?? ""}`,
      href: "/viewings",
      cta: "Reply",
    });
  }
  for (const a of agreements) {
    const signed = (a.signatures as { party: string }[] | undefined)?.some((s) => s.party === "landlord");
    if (a.status === "changes_requested" && !a.agent) todos.push({ key: `a${a._id}`, tone: "amber", title: `${a.terms?.tenantName || "The tenant"} asked for changes`, detail: `Agreement ${a.number}`, href: `/agreements/${a._id}`, cta: "Review" });
    if (a.status === "signing" && !signed) todos.push({ key: `a${a._id}`, tone: "red", title: "Your signature is needed", detail: `Agreement ${a.number} with ${a.terms?.tenantName}`, href: `/agreements/${a._id}`, cta: "Sign" });
  }
  for (const p of reportedRent) {
    todos.push({
      key: `p${p._id}`,
      tone: "amber",
      title: `${tenantProfiles.get(String(p.tenant))?.name ?? "Your tenant"} says they paid ${periodLabel(p.period)} rent`,
      detail: `${formatBDT(p.amount)}. Confirm it to issue the receipt.`,
      href: `/tenancies/${p.tenancy}`,
      cta: "Check",
    });
  }
  for (const t of currentTenancies) {
    if (t.policeForm?.submittedAt && !t.policeForm.filedOn) {
      todos.push({
        key: `f${t._id}`,
        tone: "neutral",
        title: `File ${tenantProfiles.get(String(t.tenant))?.name ?? "your tenant"}’s information form at the thana`,
        detail: "Your tenant filled it in. Print it, sign it and record the filing date.",
        href: `/tenancies/${t._id}/police-form`,
        cta: "Print",
      });
    }
  }
  for (const t of currentTenancies) {
    const l = lMap.get(String(t.listing));
    if (t.status === "notice" && t.notice?.moveOutDate) {
      const moveOut = t.notice.moveOutDate;
      todos.push({
        key: `t${t._id}`,
        tone: moveOut <= today ? "red" : "amber",
        title: moveOut <= today ? `Confirm the move-out at ${l?.title ?? "your home"}` : `${tenantProfiles.get(String(t.tenant))?.name ?? "Your tenant"} moves out ${short(moveOut)}`,
        detail: l?.status === "rented" ? "Relist the home now so the next tenant can book a viewing." : "The home is listed again.",
        href: "#tenancies",
        cta: "Manage",
      });
    }
  }
  for (const l of listings.filter((x) => x.status === "rented" && !tenancyByListing.has(x.id) && tenancies.some((t) => String(t.listing) === x.id && t.status === "ended"))) {
    todos.push({ key: `r${l.id}`, tone: "brand", title: `${l.title} is free again`, detail: "The last tenancy has ended. Relist it to find the next tenant.", href: "#listings", cta: "Relist" });
  }
  for (const l of listings.filter((x) => x.status === "live" && x.expiresAt && daysBetween(today, x.expiresAt.slice(0, 10)) <= 5)) {
    todos.push({ key: `e${l.id}`, tone: "neutral", title: `${l.title} expires soon`, detail: "Confirm it is still available to keep it in search.", href: "#listings", cta: "Confirm" });
  }

  return (
    <div className="container-page py-10">
      <PageHeader
        eyebrow={`Free plan · ${active} of ${limit} active listings`}
        title="Owner dashboard"
        actions={
          <>
            <ButtonLink href="/agreements/new" variant="secondary">
              Prepare an agreement
            </ButtonLink>
            <ButtonLink href="/dashboard/listings/new" variant="dark">
              List a property
            </ButtonLink>
          </>
        }
      />

      {/* Key numbers */}
      <div className="mt-6 grid grid-cols-2 overflow-hidden rounded-xl border border-ink-200 bg-white sm:grid-cols-4">
        <Metric label="Live listings" value={live} />
        <Metric label="Viewing requests" value={requests.length} warn={requests.length > 0} href="/viewings" />
        <Metric label="Agreements in progress" value={agreements.length} href="/agreements" />
        <Metric label="Current tenancies" value={currentTenancies.length} href="#tenancies" />
      </div>

      <div className="mt-10 grid gap-10 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-12">
          {todos.length > 0 && (
            <section>
              <SectionHead title="Needs your attention" />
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

          <AgentHomes ownerId={user._id} listings={lMap} />

          <section id="listings" className="scroll-mt-24">
            <SectionHead title="Listings" aside={`${listings.length} total`} />
            {listings.length === 0 ? (
              <EmptyState
                title="List your first property"
                body="It takes about five minutes. Add photos, set the rent and who can rent, and start getting enquiries from tenants with verified phone numbers."
                action={<ButtonLink href="/dashboard/listings/new">List a property</ButtonLink>}
              />
            ) : (
              <div className="divide-y divide-ink-100 rounded-xl border border-ink-200 bg-white">
                {listings.map((l) => (
                  <ListingRow
                    key={l.id}
                    l={l}
                    flagLabels={(l.flags ?? []).map((f) => FLAG_LABELS[f] ?? f)}
                    queue={queues.get(l.id)?.length ?? 0}
                    tenancy={tenancyByListing.get(l.id) ?? null}
                  />
                ))}
              </div>
            )}
          </section>

          <section id="tenancies" className="scroll-mt-24">
            <SectionHead title="Tenancies" aside="Created when you and a tenant both sign an agreement" />
            {currentTenancies.length === 0 && pastTenancies.length === 0 ? (
              <EmptyState
                title="No tenancies yet"
                body="When you and a tenant both sign an agreement on ToLet Dhaka, the home is marked as rented and the tenancy appears here."
                action={
                  <ButtonLink href="/agreements/new" variant="secondary">
                    Prepare an agreement
                  </ButtonLink>
                }
              />
            ) : (
              <div className="overflow-hidden rounded-xl border border-ink-200 bg-white">
                {currentTenancies.map((t) => {
                  const l = lMap.get(String(t.listing));
                  const p = tenantProfiles.get(String(t.tenant));
                  const moveOut = t.notice?.moveOutDate || "";
                  const canEnd = t.status === "notice" ? !!moveOut && moveOut <= today : t.endDate <= today;
                  return (
                    <div key={String(t._id)} className="border-b border-ink-100 p-5 last:border-0">
                      <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
                        <div className="flex min-w-0 flex-1 gap-3">
                          <Avatar name={p?.name} />
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                              <span className="font-medium text-ink-900">{p?.name ?? "Tenant"}</span>
                              {p && <VerificationBadges p={p} />}
                            </div>
                            <div className="truncate text-[13px] text-ink-500">{l?.title ?? "Listing removed"}</div>
                            <div className="num mt-1.5 text-[13px] text-ink-600">
                              {formatBDT(t.monthlyRent)}/month · {short(t.startDate)} – {short(t.endDate)} · rent due on day {t.rentDueDay}
                            </div>
                            <div className="mt-1.5">
                              {t.status === "notice" ? (
                                <StatusDot tone={canEnd ? "red" : "amber"}>
                                  {t.notice?.by === "tenant" ? "Tenant gave notice" : "You gave notice"} · moving out {short(moveOut)}
                                </StatusDot>
                              ) : t.startDate > today ? (
                                <StatusDot tone="blue">Moves in {short(t.startDate)}</StatusDot>
                              ) : (
                                <StatusDot tone="brand">Active</StatusDot>
                              )}
                            </div>
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 lg:justify-end">
                          <TenancyActions
                            id={String(t._id)}
                            role="landlord"
                            status={t.status as "active" | "notice"}
                            noticeBy={(t.notice?.by as "tenant" | "landlord" | null) ?? null}
                            earliestMoveOut={addMonthsYmd(today, t.noticeMonths)}
                            canEnd={canEnd}
                            noticeMonths={t.noticeMonths}
                            compact
                          />
                          <ButtonLink href={`/tenancies/${t._id}`} variant="secondary" size="sm">
                            Rent and receipts
                          </ButtonLink>
                          <ButtonLink href={`/agreements/${t.agreement}`} variant="ghost" size="sm">
                            Agreement
                          </ButtonLink>
                        </div>
                      </div>
                    </div>
                  );
                })}
                {pastTenancies.length > 0 && (
                  <details className="group border-t border-ink-100">
                    <summary className="cursor-pointer list-none px-5 py-3 text-[13px] font-medium text-ink-600 hover:text-ink-900">
                      Past tenancies ({pastTenancies.length}) <span className="text-ink-500 group-open:hidden">· show</span>
                    </summary>
                    <ul className="divide-y divide-ink-100 border-t border-ink-100">
                      {pastTenancies.map((t) => (
                        <li key={String(t._id)} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-[13px]">
                          <span className="text-ink-700">
                            {tenantProfiles.get(String(t.tenant))?.name ?? "Tenant"} · {lMap.get(String(t.listing))?.title}
                          </span>
                          <span className="text-ink-500">
                            {short(t.startDate)} – {short(t.notice?.moveOutDate || t.endDate)} ·{" "}
                            <Link href={`/tenancies/${t._id}`} className="link">
                              Receipts
                            </Link>{" "}
                            ·{" "}
                            <Link href={`/agreements/${t.agreement}#review`} className="link">
                              Review tenant
                            </Link>
                          </span>
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
              </div>
            )}
          </section>
        </div>

        <aside className="space-y-8">
          <section>
            <SectionHead title="Agreements in progress" aside={<Link href="/agreements" className="link">All</Link>} />
            {agreements.length === 0 ? (
              <p className="rounded-xl border border-dashed border-ink-300 px-5 py-6 text-center text-[13px] text-ink-500">
                None right now.{" "}
                <Link href="/agreements/new" className="link">
                  Prepare one
                </Link>
              </p>
            ) : (
              <ul className="divide-y divide-ink-100 rounded-xl border border-ink-200 bg-white">
                {agreements.slice(0, 6).map((a) => (
                  <li key={String(a._id)}>
                    <Link href={`/agreements/${a._id}`} className="block px-4 py-3 transition-colors hover:bg-ink-50">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="num font-mono text-[12px] text-ink-500">{a.number}</span>
                        <span className="text-[12px] text-ink-500">{AGREEMENT_STATUS[a.status as AgreementStatus]}</span>
                      </div>
                      <div className="mt-0.5 truncate text-sm text-ink-900">{a.terms?.tenantName || "Tenant not chosen"}</div>
                      <div className="truncate text-[12px] text-ink-500">{lMap.get(String(a.listing))?.title}</div>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section>
            <SectionHead title="Recent enquiries" aside={<Link href="/messages" className="link">Inbox</Link>} />
            {leads.length === 0 ? (
              <p className="rounded-xl border border-dashed border-ink-300 px-5 py-6 text-center text-[13px] text-ink-500">Messages from tenants appear here, with their household details.</p>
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
                          {LEAD_STATUS[c.status as LeadStatus]} · {lMap.get(String(c.listing))?.title}
                        </div>
                      </div>
                      {c.unreadLandlord > 0 && <span className="num mt-1 h-5 min-w-5 rounded-full bg-brand-700 px-1.5 text-center text-[11px] font-semibold leading-5 text-white">{c.unreadLandlord}</span>}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="rounded-xl border border-ink-200 bg-white p-5">
            <div className="eyebrow">ToLet Plus</div>
            <p className="mt-2 text-sm leading-relaxed text-ink-700">
              {plus
                ? `Active until ${new Date(plus.endsAt).toLocaleDateString("en-GB", { day: "numeric", month: "long" })}. You can read what previous landlords said about tenants who contact you.`
                : "Read what previous landlords said about a tenant before you sign: rent paid on time, care of the home and conduct."}
            </p>
            <Link href="/plans" className="link mt-3 inline-block text-[13px]">
              {plus ? "Manage plan" : "See ToLet Plus"}
            </Link>
          </section>
        </aside>
      </div>
    </div>
  );
}

function SectionHead({ title, aside }: { title: string; aside?: React.ReactNode }) {
  return (
    <div className="mb-3 flex items-baseline justify-between gap-4">
      <h2 className="text-[15px] font-semibold text-ink-900">{title}</h2>
      {aside && <div className="text-[13px] text-ink-500">{aside}</div>}
    </div>
  );
}

function Metric({ label, value, warn, href }: { label: string; value: number; warn?: boolean; href?: string }) {
  const inner = (
    <>
      <div className="text-[13px] text-ink-500">{label}</div>
      <div className={`num mt-1 text-[26px] font-semibold tracking-[-0.02em] ${warn ? "text-amber-700" : "text-ink-900"}`}>{value.toLocaleString("en-IN")}</div>
    </>
  );
  const cls = "block border-ink-100 px-5 py-4 [&:not(:last-child)]:border-r max-sm:[&:nth-child(2)]:border-r-0 max-sm:[&:nth-child(-n+2)]:border-b";
  return href ? (
    <Link href={href} className={`${cls} transition-colors hover:bg-ink-50`}>
      {inner}
    </Link>
  ) : (
    <div className={cls}>{inner}</div>
  );
}
