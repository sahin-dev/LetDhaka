import type { Metadata } from "next";
import Link from "next/link";
import { MessageSquare } from "lucide-react";
import { PartyCard, VerificationBadges } from "@/components/party-card";
import { ButtonLink, EmptyState, PageHeader, StatusDot, cn } from "@/components/ui";
import { requireMember } from "@/lib/auth";
import { VIEWING_STATUS, WEEKDAYS, type ViewingStatus } from "@/lib/constants";
import { formatDateTime, formatTime } from "@/lib/format";
import { AgentProfile, Listing, User, Viewing, type ViewingDoc } from "@/lib/models";
import { listingsOf, managerOf, recordsOf, sideOf } from "@/lib/roles-on-record";
import { normalizeViewing } from "@/lib/schedule";
import { partyProfiles } from "@/lib/people";
import { ordinal, viewingQueues } from "@/lib/tenancy";
import { trustViewFor, type TrustView } from "@/lib/trust";
import { ViewingActions, ViewingSettingsForm } from "./viewing-client";

export const metadata: Metadata = { title: "Viewings" };

const TONE: Record<ViewingStatus, "brand" | "amber" | "neutral" | "red" | "blue"> = {
  requested: "amber",
  confirmed: "brand",
  completed: "neutral",
  declined: "red",
  cancelled: "neutral",
};

export default async function ViewingsPage() {
  const { user, mode } = await requireMember("/viewings");
  const now = new Date();
  // Tenant account: visits you booked. Owner and agent accounts: visits to homes you handle, and your hours.
  const handling = mode !== "tenant";
  const [viewings, myListings] = await Promise.all([
    Viewing.find(recordsOf(mode, user._id))
      .sort({ startsAt: 1 })
      .limit(200)
      .lean<ViewingDoc[]>(),
    mode !== "tenant"
      ? Listing.find({ ...listingsOf(mode, user._id), status: { $in: ["live", "paused"] } })
          .select("title area viewing status")
          .sort({ updatedAt: -1 })
          .lean()
      : [],
  ]);
  const [listings, people, agents] = await Promise.all([
    Listing.find({ _id: { $in: viewings.map((v) => v.listing) } }).select("title images area houseNo road buildingName").lean(),
    User.find({ _id: { $in: viewings.flatMap((v) => [v.tenant, managerOf(v)]) } }).select("name").lean(),
    AgentProfile.find({ user: { $in: viewings.map((v) => v.agent).filter(Boolean) } }).select("user displayName").lean(),
  ]);
  const lMap = new Map(listings.map((l) => [String(l._id), l]));
  const [queues, tenantProfiles] = await Promise.all([
    viewingQueues([...new Set(viewings.map((v) => String(v.listing)))]),
    partyProfiles(handling ? viewings.map((v) => v.tenant) : [], "tenant"),
  ]);
  const pMap = new Map(people.map((p) => [String(p._id), p.name]));
  for (const a of agents) pMap.set(String(a.user), a.displayName);

  const isOpen = (v: ViewingDoc) => ["requested", "confirmed"].includes(v.status) && v.endsAt > now;
  const roleOf = (v: ViewingDoc) => sideOf(v, user._id)!;
  const waitingOn = (v: ViewingDoc) => (v.proposedBy === "tenant" ? "landlord" : "tenant") as "landlord" | "tenant";

  const needsReply = viewings.filter((v) => isOpen(v) && v.status === "requested" && waitingOn(v) === roleOf(v));
  const upcoming = viewings.filter((v) => isOpen(v) && !needsReply.includes(v));
  const past = viewings.filter((v) => !isOpen(v)).reverse().slice(0, 30);

  // Owners with ToLet Plus see the track record of tenants who asked for a viewing.
  const trust = new Map<string, TrustView>();
  for (const v of needsReply.filter((x) => mode === "landlord" && roleOf(x) === "landlord")) {
    const k = String(v.tenant);
    if (!trust.has(k)) trust.set(k, await trustViewFor(user._id, v.tenant, "tenant"));
  }

  const card = (v: ViewingDoc) => {
    const role = roleOf(v);
    const l = lMap.get(String(v.listing));
    const handler = v.agent ? "agent" : "owner";
    const other = pMap.get(String(role === "landlord" ? v.tenant : managerOf(v))) || (role === "landlord" ? "Tenant" : v.agent ? "Agent" : "Owner");
    const t = trust.get(String(v.tenant));
    const q = queues.get(String(v.listing)) ?? [];
    const pos = q.indexOf(String(v.tenant)) + 1;
    const profile = role === "landlord" ? tenantProfiles.get(String(v.tenant)) : null;
    const open = isOpen(v);
    // Still "requested" or "confirmed" after its time passed: nobody closed it.
    const lapsed = !open && (v.status === "requested" || v.status === "confirmed");
    return (
      <li key={String(v._id)} className="p-4 sm:p-5">
        <div className="flex gap-4">
          <Link href={`/listings/${v.listing}`} className="hidden h-[72px] w-24 shrink-0 overflow-hidden rounded-md bg-ink-100 sm:block">
            {l?.images?.[0]?.url && <img src={l.images[0].url.replace("w=1400", "w=300")} alt="" className="h-full w-full object-cover" />}
          </Link>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <StatusDot tone={lapsed ? "neutral" : TONE[v.status as ViewingStatus]}>
                {lapsed
                  ? v.status === "confirmed" ? "Time passed" : "Not confirmed in time"
                  : v.status === "requested" ? (waitingOn(v) === role ? "Your reply needed" : "Waiting for reply") : VIEWING_STATUS[v.status as ViewingStatus]}
              </StatusDot>
              {open && role === "tenant" && pos > 0 && (
                <span className="num text-[13px] font-medium text-ink-700">
                  {ordinal(pos)} of {q.length} in line
                </span>
              )}
              {open && role === "landlord" && q.length > 1 && <span className="num text-[13px] text-ink-500">{ordinal(pos)} of {q.length} people waiting</span>}
            </div>
            <div className="num mt-1.5 text-[17px] font-medium text-ink-900">
              {formatDateTime(v.startsAt)} – {formatTime(v.endsAt)}
            </div>
            <div className="truncate text-sm text-ink-600">
              {l?.title ?? "Listing removed"} · {role === "landlord" ? `with ${other}` : `${handler}: ${other}`}
            </div>
            {profile && (
              <div className="mt-1.5">
                <VerificationBadges p={profile} />
              </div>
            )}
            {role === "tenant" && v.status === "confirmed" && l && (
              <div className="mt-1 text-[13px] text-ink-500">Address: {[l.buildingName, l.houseNo, l.road].filter(Boolean).join(", ")}</div>
            )}
            {(v.note || v.reply) && (
              <div className="mt-2 space-y-0.5 text-[13px] text-ink-600">
                {v.note && <p>Tenant: “{v.note}”</p>}
                {v.reply && <p>{v.agent ? "Agent" : "Owner"}: “{v.reply}”</p>}
              </div>
            )}
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <ViewingActions
                id={String(v._id)}
                listingId={String(v.listing)}
                role={role}
                status={open ? v.status : lapsed && v.status === "confirmed" ? "ended" : "closed"}
                waitingOn={waitingOn(v)}
                started={v.startsAt <= now}
              />
              <ButtonLink href={`/messages/${v.conversation}`} variant="ghost" size="sm">
                <MessageSquare className="h-4 w-4" /> Chat
              </ButtonLink>
            </div>
            {profile && t && t.state !== "none" && (
              <details className="group mt-3">
                <summary className="cursor-pointer list-none text-[13px] font-medium text-ink-700 hover:text-ink-900">
                  About {other} <span className="text-ink-500 group-open:hidden">· show</span>
                </summary>
                <PartyCard profile={profile} role="tenant" trust={t} className="mt-2" />
              </details>
            )}
          </div>
        </div>
      </li>
    );
  };

  return (
    <div className="container-page py-10">
      <PageHeader
        title="Viewings"
        subtitle={
          handling
            ? "Visits tenants have booked at homes you handle, and the hours you accept them. All times are Dhaka time."
            : "Visits you have booked. All times are Dhaka time."
        }
      />

      <div className={cn("mt-8 grid gap-10", myListings.length > 0 && "xl:grid-cols-[minmax(0,1fr)_360px]")}>
        <div className="min-w-0 space-y-10">
          {viewings.length === 0 && (
            handling ? (
              <EmptyState
                title="No viewings booked yet"
                body="When a tenant books a visit to one of your listings, it appears here for you to confirm."
                action={<ButtonLink href={mode === "agent" ? "/agent" : "/dashboard"} variant="secondary">Go to dashboard</ButtonLink>}
              />
            ) : (
              <EmptyState
                title="No viewings yet"
                body="Open a home you like and choose “Book a visit” to pick a time."
                action={<ButtonLink href="/search" variant="secondary">Search homes</ButtonLink>}
              />
            )
          )}
          {needsReply.length > 0 && <Section title="Needs your reply">{needsReply.map(card)}</Section>}
          {upcoming.length > 0 && <Section title="Upcoming">{upcoming.map(card)}</Section>}
          {past.length > 0 && <Section title="Past and closed">{past.map(card)}</Section>}
        </div>

        {myListings.length > 0 && (
          <aside className="space-y-4">
            <div>
              <h2 className="text-[15px] font-semibold text-ink-900">Your viewing hours</h2>
              <p className="mt-1 text-[13px] leading-relaxed text-ink-500">Tenants can only book the times you allow.</p>
            </div>
            {myListings.map((l) => (
              <details key={String(l._id)} className="group rounded-xl border border-ink-200 bg-white p-4" open={myListings.length === 1}>
                <summary className="flex cursor-pointer list-none items-center justify-between gap-2">
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-semibold text-ink-900">{l.title}</span>
                    <span className="text-xs text-ink-500">
                      {normalizeViewing(l.viewing).days.length === 7 ? "Every day" : normalizeViewing(l.viewing).days.map((d) => WEEKDAYS[d]).join(", ")} ·{" "}
                      {normalizeViewing(l.viewing).from}–{normalizeViewing(l.viewing).to}
                    </span>
                  </span>
                  <span className="text-[13px] font-medium text-ink-600 group-open:hidden">Edit</span>
                </summary>
                <div className="mt-4 border-t border-ink-100 pt-4">
                  <ViewingSettingsForm listingId={String(l._id)} initial={normalizeViewing(l.viewing)} />
                </div>
              </details>
            ))}
          </aside>
        )}
      </div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="mb-3 text-[15px] font-semibold text-ink-900">{title}</h2>
      <ul className="divide-y divide-ink-100 rounded-xl border border-ink-200 bg-white">{children}</ul>
    </section>
  );
}
