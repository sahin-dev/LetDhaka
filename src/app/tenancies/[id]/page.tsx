import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { isValidObjectId } from "mongoose";
import { ArrowLeft, FileText, MessageSquare } from "lucide-react";
import { ButtonLink, Notice, SectionTitle, StatusDot, cn } from "@/components/ui";
import { managingAgent } from "@/lib/agent-public";
import { requireSide, requireUser } from "@/lib/auth";
import { PAYMENT_METHODS, TENANCY_STATUS, type PaymentMethod, type TenancyStatus } from "@/lib/constants";
import { formatBDT, formatDate } from "@/lib/format";
import { Agreement, Listing, RentPayment, Tenancy, User, type RentPaymentDoc, type TenancyDoc } from "@/lib/models";
import { dueDate, duePeriods, incomeYear, periodLabel } from "@/lib/rent";
import { todayYmd } from "@/lib/tenancy";
import { PaymentButton, ReviewPayment } from "./rent-client";

export const metadata: Metadata = { title: "Tenancy" };

const short = (ymd: string) => (ymd ? new Date(`${ymd}T06:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "—");

export default async function TenancyPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser(`/tenancies/${id}`);
  if (!isValidObjectId(id)) notFound();
  const t = await Tenancy.findById(id).lean<TenancyDoc>();
  if (!t) notFound();
  const role = String(t.landlord) === String(user._id) ? "landlord" : String(t.tenant) === String(user._id) ? "tenant" : null;
  if (!role) notFound();
  requireSide(user, role, `/tenancies/${id}`);
  // A chat the agent ran: the tenant may keep using it while the agent manages the home; the owner is not in it.
  const via = await managingAgent(t);
  const canMessage = !t.agent || (role === "tenant" && !!via?.current);

  const [listing, agreement, other, payments] = await Promise.all([
    Listing.findById(t.listing).select("title area").lean(),
    Agreement.findById(t.agreement).select("number conversation terms.propertyAddress").lean(),
    User.findById(role === "landlord" ? t.tenant : t.landlord).select("name").lean(),
    RentPayment.find({ tenancy: t._id }).sort({ period: -1, createdAt: -1 }).lean<RentPaymentDoc[]>(),
  ]);

  const today = todayYmd();
  const monthly = t.monthlyRent + (t.serviceCharge ?? 0);
  const periods = duePeriods(
    { startDate: t.startDate, endDate: t.endDate, status: t.status, moveOutDate: t.notice?.moveOutDate || "", endedOn: t.endedAt ? todayYmd(new Date(t.endedAt)) : "" },
    today,
  );
  const allPeriods = [...new Set([...periods, ...payments.map((p) => p.period)])].sort().reverse();
  const confirmed = payments.filter((p) => p.status === "confirmed");
  const reported = payments.filter((p) => p.status === "reported");
  const paidFor = (period: string) => confirmed.filter((p) => p.period === period).reduce((s, p) => s + p.rent + p.serviceCharge, 0);

  const rows = allPeriods.map((period) => {
    const paid = paidFor(period);
    const due = dueDate(period, t.rentDueDay);
    const state = paid >= monthly ? "paid" : paid > 0 ? "part" : !periods.includes(period) ? "none" : due < today ? "overdue" : "due";
    return { period, due, paid, state, receipts: confirmed.filter((p) => p.period === period), waiting: reported.filter((p) => p.period === period) };
  });
  const overdue = rows.filter((r) => r.state === "overdue" || (r.state === "part" && r.due < today));
  const owed = overdue.reduce((s, r) => s + (monthly - r.paid), 0);
  const thisYear = incomeYear(today.slice(0, 7));
  const paidThisYear = confirmed.filter((p) => p.period >= thisYear.from && p.period <= thisYear.to).reduce((s, p) => s + p.amount, 0);
  const firstUnpaid = [...rows].reverse().find((r) => r.state !== "paid" && r.state !== "none")?.period ?? rows[0]?.period ?? today.slice(0, 7);
  const offerPeriods = [...new Set([...allPeriods, ...nextMonths(today, 3)])].sort().reverse();
  const years = [...new Set(confirmed.map((p) => incomeYear(p.period).start))].sort().reverse();

  const pf = t.policeForm;
  const back = role === "tenant" ? { href: "/my-home", label: "My home" } : { href: "/dashboard#tenancies", label: "Dashboard" };

  return (
    <div className="container-page py-10">
      <Link href={back.href} className="inline-flex items-center gap-1.5 text-sm text-ink-500 hover:text-ink-900">
        <ArrowLeft className="h-4 w-4" /> {back.label}
      </Link>

      <header className="mt-4 flex flex-col gap-4 border-b border-ink-200 pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <div className="eyebrow">
            Tenancy{agreement?.number ? ` · Agreement ${agreement.number}` : ""}
          </div>
          <h1 className="mt-2 font-serif text-[30px] leading-tight tracking-[-0.01em] text-ink-900">{listing?.title ?? "Home"}</h1>
          <p className="mt-1 text-sm text-ink-500">{agreement?.terms?.propertyAddress}</p>
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-ink-600">
            <StatusDot tone={t.status === "active" ? "brand" : t.status === "notice" ? "amber" : "neutral"}>{TENANCY_STATUS[t.status as TenancyStatus]}</StatusDot>
            <span>
              {role === "landlord" ? "Tenant" : "Owner"}: <span className="font-medium text-ink-900">{other?.name || "—"}</span>
            </span>
            <span className="num">
              {short(t.startDate)} – {short(t.notice?.moveOutDate || t.endDate)}
            </span>
          </div>
        </div>
        <div className="flex shrink-0 flex-wrap gap-2">
          <ButtonLink href={`/agreements/${t.agreement}`} variant="secondary" size="sm">
            <FileText className="h-4 w-4" /> Agreement
          </ButtonLink>
          {agreement?.conversation && canMessage && (
            <ButtonLink href={`/messages/${agreement.conversation}`} variant="secondary" size="sm">
              <MessageSquare className="h-4 w-4" /> {t.agent ? "Message agent" : "Message"}
            </ButtonLink>
          )}
        </div>
      </header>

      <dl className="grid grid-cols-2 gap-x-6 gap-y-5 border-b border-ink-200 py-6 sm:grid-cols-4">
        <Fact label="Rent per month" value={formatBDT(monthly)} sub={t.serviceCharge ? `${formatBDT(t.monthlyRent)} + ${formatBDT(t.serviceCharge)} service` : undefined} />
        <Fact label="Due by" value={`Day ${Math.min(t.rentDueDay, 28)} of each month`} sub="Paid in advance for the month" />
        <Fact label={`Paid in income year ${thisYear.label}`} value={formatBDT(paidThisYear)} sub="July to June, with receipts" />
        <Fact label="Overdue" value={owed > 0 ? formatBDT(owed) : "Nothing"} sub={overdue.length ? `${overdue.length} ${overdue.length === 1 ? "month" : "months"}` : "All months up to date"} warn={owed > 0} />
      </dl>

      <div className="mt-10 grid gap-10 lg:grid-cols-[minmax(0,1fr)_320px]">
        <section>
          <SectionTitle
            aside={
              t.status !== "ended" || role === "landlord" ? (
                <PaymentButton
                  tenancyId={id}
                  role={role}
                  periods={offerPeriods}
                  suggestedPeriod={firstUnpaid}
                  rent={t.monthlyRent}
                  serviceCharge={t.serviceCharge ?? 0}
                  today={today}
                />
              ) : null
            }
          >
            Rent and receipts
          </SectionTitle>

          {reported.length > 0 && (
            <div className="mt-4 space-y-2">
              {reported.map((p) => {
                const label = `${periodLabel(p.period)} · ${formatBDT(p.amount)} by ${PAYMENT_METHODS[p.method as PaymentMethod]}${p.reference ? ` · ref ${p.reference}` : ""} · paid ${short(p.paidOn)}`;
                return (
                  <div key={String(p._id)} className="flex flex-col gap-3 rounded-lg border border-amber-200 bg-amber-50/60 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0 text-sm">
                      <div className="font-medium text-ink-900">{role === "landlord" ? "Your tenant says they paid" : "Waiting for your owner to confirm"}</div>
                      <div className="num text-ink-600">{label}</div>
                    </div>
                    {role === "landlord" && <ReviewPayment tenancyId={id} paymentId={String(p._id)} label={label} />}
                  </div>
                );
              })}
            </div>
          )}

          {rows.length === 0 ? (
            <p className="mt-4 text-sm text-ink-500">Rent starts in {periodLabel(t.startDate.slice(0, 7))}. Payments and receipts appear here month by month.</p>
          ) : (
            <div className="mt-4 overflow-x-auto rounded-xl border border-ink-200 bg-white">
              <table className="w-full min-w-[560px] text-sm">
                <thead>
                  <tr className="border-b border-ink-100 text-left text-xs text-ink-500">
                    <th className="px-4 py-2.5 font-medium">Month</th>
                    <th className="px-4 py-2.5 font-medium">Due by</th>
                    <th className="px-4 py-2.5 text-right font-medium">Received</th>
                    <th className="px-4 py-2.5 font-medium">Status</th>
                    <th className="px-4 py-2.5 font-medium">Receipt</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-ink-100">
                  {rows.map((r) => (
                    <tr key={r.period} className="align-top">
                      <td className="px-4 py-3 font-medium text-ink-900">{periodLabel(r.period)}</td>
                      <td className="num px-4 py-3 text-ink-600">{short(r.due)}</td>
                      <td className="num px-4 py-3 text-right text-ink-900">{r.paid ? formatBDT(r.paid) : "—"}</td>
                      <td className="px-4 py-3">
                        <RowStatus state={r.state} short={monthly - r.paid} waiting={r.waiting.length > 0} />
                      </td>
                      <td className="px-4 py-3">
                        {r.receipts.length === 0 ? (
                          <span className="text-ink-500">—</span>
                        ) : (
                          <div className="flex flex-col gap-0.5">
                            {r.receipts.map((p) => (
                              <Link key={String(p._id)} href={`/tenancies/${id}/receipts/${p._id}`} className="link num whitespace-nowrap">
                                No. {p.receiptNo}
                              </Link>
                            ))}
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {payments.some((p) => p.status === "rejected") && (
            <details className="mt-4 text-sm">
              <summary className="cursor-pointer text-ink-600 hover:text-ink-900">Payments marked as not received</summary>
              <ul className="mt-2 space-y-1.5 text-ink-600">
                {payments
                  .filter((p) => p.status === "rejected")
                  .map((p) => (
                    <li key={String(p._id)} className="num">
                      {periodLabel(p.period)} · {formatBDT(p.amount)} by {PAYMENT_METHODS[p.method as PaymentMethod]}
                      {p.reference ? ` (${p.reference})` : ""} · {p.note}
                    </li>
                  ))}
              </ul>
            </details>
          )}

          <p className="hint mt-4 max-w-2xl">
            Under section 13 of the Premises Rent Control Act 1991 the owner gives a signed receipt for every rent payment and keeps a counterfoil. Receipts here are
            numbered in sequence in the owner’s receipt book and cannot be changed once issued.
          </p>
        </section>

        <aside className="space-y-6">
          <div className="rounded-xl border border-ink-200 bg-white p-5">
            <h2 className="text-[15px] font-semibold text-ink-900">Rent statement for tax</h2>
            <p className="mt-1 text-sm leading-relaxed text-ink-600">
              One page with every receipt in an income year (1 July – 30 June), for {role === "tenant" ? "your tax return or your employer’s house-rent claim" : "declaring rental income in your tax return"}.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              {(years.length ? years : [thisYear.start]).slice(0, 4).map((y) => (
                <ButtonLink key={y} href={`/tenancies/${id}/statement?year=${y}`} variant="secondary" size="sm" className="num">
                  {y}–{String(y + 1).slice(2)}
                </ButtonLink>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-ink-200 bg-white p-5">
            <h2 className="text-[15px] font-semibold text-ink-900">Police registration</h2>
            <p className="mt-1 text-sm leading-relaxed text-ink-600">
              Dhaka Metropolitan Police ask owners to file a tenant information form at the local thana for every new tenant.
            </p>
            <div className="mt-3">
              {pf?.filedOn ? (
                <Notice tone="brand" title={`Filed at ${pf.thana} thana`}>
                  On {short(pf.filedOn)}.
                </Notice>
              ) : pf?.submittedAt ? (
                <Notice tone="amber" title={role === "landlord" ? "Ready for you to file" : "Waiting for your owner to file it"}>
                  {role === "landlord" ? "Print it, sign it and hand it to your thana, then record the date." : `You filled it in on ${formatDate(pf.submittedAt)}.`}
                </Notice>
              ) : (
                <Notice tone="neutral" title={role === "tenant" ? "Not filled in yet" : "Your tenant has not filled it in yet"}>
                  {role === "tenant" ? "It takes about 5 minutes. Your owner prints it for the thana." : "You are told when it is ready to print."}
                </Notice>
              )}
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              {role === "tenant" && t.status !== "ended" && (
                <ButtonLink href={`/tenancies/${id}/police-form?edit=1`} size="sm" variant={pf?.submittedAt ? "secondary" : "primary"}>
                  {pf?.submittedAt ? "Update the form" : "Fill in the form"}
                </ButtonLink>
              )}
              {pf?.submittedAt && (
                <ButtonLink href={`/tenancies/${id}/police-form`} size="sm" variant={role === "landlord" && !pf.filedOn ? "primary" : "secondary"}>
                  {role === "landlord" && !pf.filedOn ? "Print and file" : "View form"}
                </ButtonLink>
              )}
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}

function nextMonths(today: string, n: number) {
  const [y, m] = today.split("-").map(Number);
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(Date.UTC(y, m + i, 1));
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
  });
}

function RowStatus({ state, short: left, waiting }: { state: string; short: number; waiting: boolean }) {
  if (waiting && state !== "paid") return <StatusDot tone="blue">Awaiting confirmation</StatusDot>;
  if (state === "paid") return <StatusDot tone="brand">Paid</StatusDot>;
  if (state === "part") return <StatusDot tone="amber">{formatBDT(left)} short</StatusDot>;
  if (state === "overdue") return <StatusDot tone="red">Overdue</StatusDot>;
  if (state === "due") return <StatusDot tone="neutral">Due</StatusDot>;
  return <StatusDot tone="neutral">Not due yet</StatusDot>;
}

function Fact({ label, value, sub, warn }: { label: string; value: string; sub?: string; warn?: boolean }) {
  return (
    <div>
      <dt className="text-xs text-ink-500">{label}</dt>
      <dd className={cn("num mt-0.5 font-semibold", warn ? "text-red-700" : "text-ink-900")}>{value}</dd>
      {sub && <dd className="mt-0.5 text-xs text-ink-500">{sub}</dd>}
    </div>
  );
}
