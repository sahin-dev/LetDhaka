import type { Metadata } from "next";
import Link from "next/link";
import { ArrowUpRight, FileText, MessageSquare, Phone, Receipt } from "lucide-react";
import { AgentCard } from "@/components/agent-card";
import { PartyCard } from "@/components/party-card";
import { TenancyActions } from "@/components/tenancy-actions";
import { ButtonLink, EmptyState, Notice, PageHeader, StatusDot } from "@/components/ui";
import { managingAgent } from "@/lib/agent-public";
import { requireMode } from "@/lib/auth";
import { TENANCY_STATUS, type TenancyStatus } from "@/lib/constants";
import { formatBDT, formatLongDate, formatPhone } from "@/lib/format";
import { Agreement, Listing, Review, Tenancy, User, type TenancyDoc } from "@/lib/models";
import { partyProfiles } from "@/lib/people";
import { addMonthsYmd, daysBetween, nextRentDue, todayYmd } from "@/lib/tenancy";

export const metadata: Metadata = { title: "My home" };

const long = (ymd: string) => (ymd ? formatLongDate(`${ymd}T06:00:00Z`) : "—");
const short = (ymd: string) => new Date(`${ymd}T06:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

export default async function MyHomePage() {
  const user = await requireMode("tenant", "/my-home");
  const tenancies = await Tenancy.find({ tenant: user._id }).sort({ startDate: -1 }).limit(50).lean<TenancyDoc[]>();
  const [listings, agreements, reviews, owners, handled, ownerNumbers] = await Promise.all([
    Listing.find({ _id: { $in: tenancies.map((t) => t.listing) } }).select("title images area").lean(),
    Agreement.find({ _id: { $in: tenancies.map((t) => t.agreement) } }).select("number conversation terms.propertyAddress terms.landlordPhone terms.landlordName").lean(),
    Review.find({ reviewer: user._id, agreement: { $in: tenancies.map((t) => t.agreement) } }).select("agreement").lean(),
    partyProfiles(tenancies.map((t) => t.landlord), "landlord"),
    Promise.all(tenancies.map(async (t) => [String(t._id), await managingAgent(t)] as const)),
    // Once an agent stops managing a home, the tenant needs a direct way to reach the owner.
    User.find({ _id: { $in: tenancies.filter((t) => t.agent).map((t) => t.landlord) } }).select("phone").lean(),
  ]);
  const agentBy = new Map(handled);
  const lMap = new Map(listings.map((l) => [String(l._id), l]));
  const aMap = new Map(agreements.map((a) => [String(a._id), a]));
  const reviewed = new Set(reviews.map((r) => String(r.agreement)));
  const today = todayYmd();

  const current = tenancies.filter((t) => t.status !== "ended");
  const past = tenancies.filter((t) => t.status === "ended");

  return (
    <div className="container-page py-10">
      <PageHeader title="My home" subtitle="The home you rent through ToLet Dhaka, your agreement, rent dates and moving out." />

      {tenancies.length === 0 && (
        <EmptyState
          className="mt-8"
          title="You are not renting through ToLet Dhaka yet"
          body="When you and an owner both sign a rental agreement here, your home, rent dates and agreement appear on this page."
          action={<ButtonLink href="/search">Find a home</ButtonLink>}
        />
      )}

      {current.map((t) => {
        const l = lMap.get(String(t.listing));
        const a = aMap.get(String(t.agreement));
        const owner = owners.get(String(t.landlord));
        const via = agentBy.get(String(t._id));
        const number = ownerNumbers.find((u) => String(u._id) === String(t.landlord))?.phone;
        const phone = t.agent ? (via?.current || !number ? "" : formatPhone(number)) : (a?.terms?.landlordPhone ?? "");
        const started = t.startDate <= today;
        const due = nextRentDue(t, today);
        const dueIn = daysBetween(today, due);
        const termLeft = daysBetween(today, t.endDate);
        const moveOut = t.notice?.moveOutDate || "";
        const canEnd = t.status === "notice" ? !!moveOut && moveOut <= today : t.endDate <= today;
        return (
          <section key={String(t._id)} className="mt-8">
            <div className="grid overflow-hidden rounded-xl border border-ink-200 bg-white lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
              <div className="relative aspect-[16/10] bg-ink-100 lg:aspect-auto">
                {l?.images?.[0]?.url && <img src={l.images[0].url.replace("w=1400", "w=1000")} alt="" className="absolute inset-0 h-full w-full object-cover" />}
              </div>
              <div className="flex flex-col p-6 sm:p-8">
                <StatusDot tone={t.status === "notice" ? "amber" : started ? "brand" : "blue"}>
                  {t.status === "notice" ? `Moving out ${short(moveOut)}` : started ? "Your current home" : `Moving in ${short(t.startDate)}`}
                </StatusDot>
                <h2 className="mt-3 font-serif text-[28px] leading-tight tracking-[-0.01em] text-ink-900">{l?.title ?? "Your home"}</h2>
                <p className="mt-1.5 text-sm text-ink-500">{a?.terms?.propertyAddress}</p>

                <dl className="mt-6 grid grid-cols-2 gap-x-6 gap-y-5 border-t border-ink-100 pt-6">
                  <Fact label="Monthly rent" value={formatBDT(t.monthlyRent + (t.serviceCharge ?? 0))} sub={t.serviceCharge ? `${formatBDT(t.monthlyRent)} + ${formatBDT(t.serviceCharge)} service` : undefined} />
                  <Fact
                    label="Next rent due"
                    value={short(due)}
                    sub={dueIn === 0 ? "Today" : `In ${dueIn} ${dueIn === 1 ? "day" : "days"}`}
                    warn={dueIn <= 3}
                  />
                  <Fact label="Fixed term" value={`${short(t.startDate)} – ${short(t.endDate)}`} sub={termLeft > 0 ? `${Math.round(termLeft / 30)} months left` : "Term completed, rolling on"} />
                  <Fact label="Notice period" value={`${t.noticeMonths} ${t.noticeMonths === 1 ? "month" : "months"}`} sub={`Earliest move-out if given today: ${short(addMonthsYmd(today, t.noticeMonths))}`} />
                </dl>

                <div className="mt-auto flex flex-wrap gap-2 pt-6">
                  <ButtonLink href={`/tenancies/${t._id}`} size="sm">
                    <Receipt className="h-4 w-4" /> Rent and receipts
                  </ButtonLink>
                  <ButtonLink href={`/agreements/${t.agreement}`} variant="secondary" size="sm">
                    <FileText className="h-4 w-4" /> Signed agreement
                  </ButtonLink>
                  {a?.conversation && (!t.agent || via?.current) && (
                    <ButtonLink href={`/messages/${a.conversation}`} variant="secondary" size="sm">
                      <MessageSquare className="h-4 w-4" /> {t.agent ? "Message agent" : "Message owner"}
                    </ButtonLink>
                  )}
                  {phone && (
                    <a href={`tel:${phone.replace(/\D/g, "")}`} className="inline-flex h-8 items-center gap-2 rounded-lg px-3 text-[13px] font-medium text-ink-700 hover:bg-ink-100">
                      <Phone className="h-4 w-4" /> {phone}
                    </a>
                  )}
                </div>
              </div>
            </div>

            {!t.policeForm?.submittedAt && (
              <Notice tone="amber" className="mt-6" title="Fill in the tenant information form for the police">
                Dhaka Metropolitan Police ask your owner to file it at the thana.{" "}
                <Link href={`/tenancies/${t._id}/police-form?edit=1`} className="link">
                  Fill it in now
                </Link>{" "}
                (about 5 minutes).
              </Notice>
            )}

            <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
              <div className="rounded-xl border border-ink-200 bg-white p-6">
                <h3 className="text-[15px] font-semibold text-ink-900">Moving out</h3>
                {t.status === "active" && (
                  <p className="mt-1.5 text-sm leading-relaxed text-ink-600">
                    When you decide to leave, give notice here. The owner is told immediately and the notice is recorded against your agreement, so there is no dispute about when it was given.
                  </p>
                )}
                {t.status === "notice" && (
                  <Notice tone="amber" className="mt-3" title={`${t.notice?.by === "tenant" ? "You gave" : "The owner gave"} notice. Move-out date: ${long(moveOut)}`}>
                    {t.notice?.reason ? `Reason: ${t.notice.reason}. ` : ""}
                    {canEnd ? "The move-out date has arrived. Once you have handed back the keys, confirm it below." : "Arrange the handover, the final meter readings and the return of your deposit with the owner."}
                  </Notice>
                )}
                <div className="mt-4">
                  <TenancyActions
                    id={String(t._id)}
                    role="tenant"
                    status={t.status as "active" | "notice"}
                    noticeBy={(t.notice?.by as "tenant" | "landlord" | null) ?? null}
                    earliestMoveOut={addMonthsYmd(today, t.noticeMonths)}
                    canEnd={canEnd}
                    noticeMonths={t.noticeMonths}
                  />
                </div>
                {started && !reviewed.has(String(t.agreement)) && (
                  <p className="mt-5 border-t border-ink-100 pt-4 text-sm text-ink-600">
                    Help other tenants: <Link href={`/agreements/${t.agreement}#review`} className="link">leave a private review of your owner</Link>. They never see it.
                  </p>
                )}
              </div>
              <div className="space-y-4">
                {owner && <PartyCard profile={owner} role="landlord" />}
                {via?.current && <AgentCard agent={via.agent} />}
              </div>
            </div>
          </section>
        );
      })}

      {past.length > 0 && (
        <section className="mt-12">
          <h2 className="mb-3 text-[15px] font-semibold text-ink-900">Previous homes</h2>
          <div className="divide-y divide-ink-100 rounded-xl border border-ink-200 bg-white">
            {past.map((t) => {
              const l = lMap.get(String(t.listing));
              return (
                <div key={String(t._id)} className="flex flex-wrap items-center gap-4 px-5 py-4">
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-medium text-ink-900">{l?.title ?? "Home"}</div>
                    <div className="text-[13px] text-ink-500">
                      {short(t.startDate)} – {t.notice?.moveOutDate ? short(t.notice.moveOutDate) : short(t.endDate)} · {formatBDT(t.monthlyRent)}/month · {TENANCY_STATUS[t.status as TenancyStatus]}
                    </div>
                  </div>
                  {!reviewed.has(String(t.agreement)) && (
                    <Link href={`/agreements/${t.agreement}#review`} className="link text-[13px]">
                      Review the owner
                    </Link>
                  )}
                  <Link href={`/tenancies/${t._id}`} className="text-[13px] font-medium text-ink-700 hover:text-ink-900">
                    Receipts
                  </Link>
                  <Link href={`/agreements/${t.agreement}`} className="inline-flex items-center gap-1 text-[13px] font-medium text-ink-700 hover:text-ink-900">
                    Agreement <ArrowUpRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}

function Fact({ label, value, sub, warn }: { label: string; value: string; sub?: string; warn?: boolean }) {
  return (
    <div>
      <dt className="text-xs text-ink-500">{label}</dt>
      <dd className="num mt-0.5 font-semibold text-ink-900">{value}</dd>
      {sub && <dd className={warn ? "mt-0.5 text-xs font-medium text-amber-700" : "mt-0.5 text-xs text-ink-500"}>{sub}</dd>}
    </div>
  );
}
