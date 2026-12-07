import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { isValidObjectId } from "mongoose";
import { ArrowLeft } from "lucide-react";
import { managingAgent } from "@/lib/agent-public";
import { requireSide, requireUser } from "@/lib/auth";
import { PAYMENT_METHODS, type PaymentMethod } from "@/lib/constants";
import { formatBDT, formatPhone } from "@/lib/format";
import { Agreement, RentPayment, Tenancy, User, type RentPaymentDoc, type TenancyDoc } from "@/lib/models";
import { amountInWords, bnDigits, periodLabel } from "@/lib/rent";
import { todayYmd } from "@/lib/tenancy";
import { PrintButton } from "../rent-client";

export const metadata: Metadata = { title: "Rent statement" };

const short = (ymd: string) => new Date(`${ymd}T06:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

/** Every receipt in one Bangladeshi income year (1 July – 30 June), for tax returns and house-rent claims. */
export default async function StatementPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ year?: string }> }) {
  const { id } = await params;
  const { year } = await searchParams;
  const user = await requireUser(`/tenancies/${id}/statement`);
  if (!isValidObjectId(id)) notFound();
  const t = await Tenancy.findById(id).lean<TenancyDoc>();
  if (!t || ![String(t.landlord), String(t.tenant)].includes(String(user._id))) notFound();
  requireSide(user, String(t.landlord) === String(user._id) ? "landlord" : "tenant", `/tenancies/${id}/statement${year ? `?year=${year}` : ""}`);

  const now = todayYmd();
  const current = Number(now.slice(5, 7)) >= 7 ? Number(now.slice(0, 4)) : Number(now.slice(0, 4)) - 1;
  const start = /^\d{4}$/.test(year ?? "") ? Number(year) : current;
  const from = `${start}-07`;
  const to = `${start + 1}-06`;
  const label = `${start}–${String(start + 1).slice(2)}`;

  const [payments, agreement, landlord, tenant] = await Promise.all([
    RentPayment.find({ tenancy: t._id, status: "confirmed", period: { $gte: from, $lte: to } }).sort({ period: 1, paidOn: 1 }).lean<RentPaymentDoc[]>(),
    Agreement.findById(t.agreement).select("number terms.propertyAddress terms.landlordName terms.tenantName").lean(),
    User.findById(t.landlord).select("name phone").lean(),
    User.findById(t.tenant).select("name phone").lean(),
  ]);
  const hideOwnerPhone = String(t.tenant) === String(user._id) && !!(await managingAgent(t))?.current;
  const total = payments.reduce((s, p) => s + p.amount, 0);
  const rentOnly = payments.reduce((s, p) => s + p.rent, 0);

  return (
    <div className="container-page max-w-3xl py-10 print:max-w-none print:py-0">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link href={`/tenancies/${id}`} className="inline-flex items-center gap-1.5 text-sm text-ink-500 hover:text-ink-900">
          <ArrowLeft className="h-4 w-4" /> Rent and receipts
        </Link>
        <div className="flex items-center gap-2">
          <Link href={`?year=${start - 1}`} className="link num text-sm">
            ← {start - 1}–{String(start).slice(2)}
          </Link>
          {start < current && (
            <Link href={`?year=${start + 1}`} className="link num text-sm">
              {start + 1}–{String(start + 2).slice(2)} →
            </Link>
          )}
          <PrintButton label="Print or save as PDF" />
        </div>
      </div>

      <article className="rounded-xl border border-ink-300 bg-white p-8 sm:p-10 print:rounded-none print:border-0 print:p-0">
        <header className="border-b border-ink-200 pb-5">
          <h1 className="font-serif text-[26px] leading-tight text-ink-900">Rent statement, income year {label}</h1>
          <div className="font-bangla text-lg text-ink-700">ভাড়া পরিশোধের বিবরণী, আয় বর্ষ {bnDigits(label)}</div>
          <p className="num mt-2 text-sm text-ink-500">1 July {start} to 30 June {start + 1}</p>
        </header>

        <dl className="mt-6 grid gap-x-8 gap-y-4 text-sm sm:grid-cols-2">
          <Item label="Tenant" value={agreement?.terms?.tenantName || tenant?.name || ""} sub={tenant?.phone ? formatPhone(tenant.phone) : ""} />
          <Item label="Owner" value={agreement?.terms?.landlordName || landlord?.name || ""} sub={landlord?.phone && !hideOwnerPhone ? formatPhone(landlord.phone) : ""} />
          <div className="sm:col-span-2">
            <Item label="Premises" value={agreement?.terms?.propertyAddress || ""} sub={agreement?.number ? `Agreement ${agreement.number}` : ""} />
          </div>
        </dl>

        {payments.length === 0 ? (
          <p className="mt-8 text-sm text-ink-500">No receipts were issued for this income year.</p>
        ) : (
          <table className="mt-7 w-full text-sm">
            <thead>
              <tr className="border-y border-ink-200 text-left text-xs text-ink-500">
                <th className="py-2 font-medium">Month</th>
                <th className="py-2 font-medium">Receipt</th>
                <th className="py-2 font-medium">Paid on</th>
                <th className="py-2 font-medium">Method</th>
                <th className="py-2 text-right font-medium">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-ink-100">
              {payments.map((p) => (
                <tr key={String(p._id)}>
                  <td className="py-2.5 text-ink-900">{periodLabel(p.period)}</td>
                  <td className="num py-2.5 text-ink-700">{p.receiptNo}</td>
                  <td className="num py-2.5 text-ink-700">{short(p.paidOn)}</td>
                  <td className="py-2.5 text-ink-700">{PAYMENT_METHODS[p.method as PaymentMethod]}</td>
                  <td className="num py-2.5 text-right text-ink-900">{formatBDT(p.amount)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-ink-900">
                <td colSpan={4} className="py-3 font-semibold text-ink-900">
                  Total paid, {payments.length} {payments.length === 1 ? "receipt" : "receipts"}
                </td>
                <td className="num py-3 text-right text-lg font-semibold text-ink-900">{formatBDT(total)}</td>
              </tr>
            </tfoot>
          </table>
        )}
        {payments.length > 0 && (
          <div className="mt-2 space-y-1 text-sm text-ink-700">
            <p>
              <span className="text-ink-500">In words:</span> {amountInWords(total)}
            </p>
            {rentOnly !== total && (
              <p className="num text-ink-500">
                Of which house rent {formatBDT(rentOnly)}; service charges and other costs {formatBDT(total - rentOnly)}.
              </p>
            )}
          </div>
        )}
        <p className="mt-8 border-t border-ink-100 pt-4 text-[12px] leading-relaxed text-ink-500">
          Built from receipts the owner issued on ToLet Dhaka under section 13 of the Premises Rent Control Act 1991. Each receipt can be printed on its own from the
          tenancy page.
        </p>
      </article>
    </div>
  );
}

function Item({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div>
      <dt className="text-xs text-ink-500">{label}</dt>
      <dd className="mt-0.5 font-medium text-ink-900">{value || "—"}</dd>
      {sub && <dd className="text-[13px] text-ink-500">{sub}</dd>}
    </div>
  );
}
