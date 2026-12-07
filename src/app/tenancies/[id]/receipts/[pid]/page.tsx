import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { isValidObjectId } from "mongoose";
import { ArrowLeft } from "lucide-react";
import { managingAgent } from "@/lib/agent-public";
import { requireSide, requireUser } from "@/lib/auth";
import { PAYMENT_METHODS, PAYMENT_METHODS_BN, type PaymentMethod } from "@/lib/constants";
import { formatBDT, formatPhone } from "@/lib/format";
import { Agreement, RentPayment, Tenancy, User, type RentPaymentDoc, type TenancyDoc } from "@/lib/models";
import { amountInWords, bnDigits, formatBDTBn, periodLabel, periodLabelBn } from "@/lib/rent";
import { PrintButton } from "../../rent-client";

export const metadata: Metadata = { title: "Rent receipt" };

const long = (ymd: string) => new Date(`${ymd}T06:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
const bnDate = (ymd: string) => bnDigits(ymd.split("-").reverse().join("/"));

export default async function ReceiptPage({ params }: { params: Promise<{ id: string; pid: string }> }) {
  const { id, pid } = await params;
  const user = await requireUser(`/tenancies/${id}/receipts/${pid}`);
  if (!isValidObjectId(id) || !isValidObjectId(pid)) notFound();
  const [t, p] = await Promise.all([Tenancy.findById(id).lean<TenancyDoc>(), RentPayment.findOne({ _id: pid, tenancy: id }).lean<RentPaymentDoc>()]);
  if (!t || !p || p.status !== "confirmed") notFound();
  if (![String(t.landlord), String(t.tenant)].includes(String(user._id))) notFound();
  requireSide(user, String(t.landlord) === String(user._id) ? "landlord" : "tenant", `/tenancies/${id}/receipts/${pid}`);

  const [agreement, landlord, tenant] = await Promise.all([
    Agreement.findById(t.agreement).select("number terms.propertyAddress terms.landlordName terms.tenantName").lean(),
    User.findById(t.landlord).select("name phone").lean(),
    User.findById(t.tenant).select("name phone").lean(),
  ]);
  const landlordName = agreement?.terms?.landlordName || landlord?.name || "";
  const tenantName = agreement?.terms?.tenantName || tenant?.name || "";
  const method = p.method as PaymentMethod;
  const hideOwnerPhone = String(t.tenant) === String(user._id) && !!(await managingAgent(t))?.current;
  const lines = [
    { en: "House rent", bn: "বাড়ি ভাড়া", v: p.rent },
    { en: "Service charge", bn: "সার্ভিস চার্জ", v: p.serviceCharge },
    { en: p.otherNote || "Other", bn: "অন্যান্য", v: p.other },
  ].filter((l) => l.v > 0);

  return (
    <div className="container-page max-w-3xl py-10 print:max-w-none print:py-0">
      <div className="mb-6 flex items-center justify-between print:hidden">
        <Link href={`/tenancies/${id}`} className="inline-flex items-center gap-1.5 text-sm text-ink-500 hover:text-ink-900">
          <ArrowLeft className="h-4 w-4" /> Rent and receipts
        </Link>
        <PrintButton label="Print or save as PDF" />
      </div>

      <article className="rounded-xl border border-ink-300 bg-white p-8 sm:p-10 print:rounded-none print:border-ink-900 print:p-8">
        <header className="flex items-start justify-between gap-6 border-b border-ink-200 pb-5">
          <div>
            <h1 className="font-serif text-[26px] leading-tight text-ink-900">Rent receipt</h1>
            <div className="font-bangla text-lg text-ink-700">ভাড়া প্রাপ্তির রশিদ</div>
          </div>
          <div className="text-right text-sm">
            <div className="text-ink-500">
              Receipt no. <span className="font-bangla">/ রশিদ নং</span>
            </div>
            <div className="num text-lg font-semibold text-ink-900">{p.receiptNo}</div>
            <div className="num mt-1 text-ink-600">
              {long(p.paidOn)} <span className="font-bangla">· {bnDate(p.paidOn)}</span>
            </div>
          </div>
        </header>

        <dl className="mt-6 grid gap-x-8 gap-y-4 text-sm sm:grid-cols-2">
          <Row en="Received from (tenant)" bn="ভাড়াটিয়ার নাম" value={tenantName} sub={tenant?.phone ? formatPhone(tenant.phone) : ""} />
          <Row en="Received by (owner)" bn="বাড়িওয়ালার নাম" value={landlordName} sub={landlord?.phone && !hideOwnerPhone ? formatPhone(landlord.phone) : ""} />
          <Row en="For the month of" bn="ভাড়ার মাস" value={periodLabel(p.period)} sub={periodLabelBn(p.period)} />
          <Row
            en="Paid by"
            bn="পরিশোধের মাধ্যম"
            value={`${PAYMENT_METHODS[method]}${p.reference ? ` · ${p.reference}` : ""}`}
            sub={PAYMENT_METHODS_BN[method]}
          />
          <div className="sm:col-span-2">
            <Row en="Premises" bn="বাসার ঠিকানা" value={agreement?.terms?.propertyAddress || ""} sub={agreement?.number ? `Agreement ${agreement.number}` : ""} />
          </div>
        </dl>

        <table className="mt-7 w-full text-sm">
          <thead>
            <tr className="border-y border-ink-200 text-left text-xs text-ink-500">
              <th className="py-2 font-medium">
                Description <span className="font-bangla">/ বিবরণ</span>
              </th>
              <th className="py-2 text-right font-medium">
                Amount <span className="font-bangla">/ টাকা</span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-ink-100">
            {lines.map((l) => (
              <tr key={l.en}>
                <td className="py-2.5 text-ink-800">
                  {l.en} <span className="font-bangla text-ink-500">/ {l.bn}</span>
                </td>
                <td className="num py-2.5 text-right text-ink-900">{formatBDT(l.v)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t-2 border-ink-900">
              <td className="py-3 font-semibold text-ink-900">
                Total received <span className="font-bangla font-normal text-ink-600">/ মোট</span>
              </td>
              <td className="num py-3 text-right text-lg font-semibold text-ink-900">
                {formatBDT(p.amount)}
                <div className="font-bangla text-sm font-normal text-ink-600">{formatBDTBn(p.amount)}</div>
              </td>
            </tr>
          </tfoot>
        </table>
        <p className="mt-2 text-sm text-ink-700">
          <span className="text-ink-500">In words:</span> {amountInWords(p.amount)}
        </p>

        <footer className="mt-10 grid gap-8 sm:grid-cols-2">
          <div className="text-xs leading-relaxed text-ink-500">
            Confirmed by the owner on ToLet Dhaka from their verified mobile number on{" "}
            {new Date(p.confirmedAt ?? p.updatedAt).toLocaleString("en-GB", { timeZone: "Asia/Dhaka", dateStyle: "long", timeStyle: "short" })}. The owner keeps this record as
            the counterfoil.
          </div>
          <div className="self-end text-sm">
            <div className="h-12 border-b border-ink-400" />
            <div className="mt-1.5 text-ink-700">
              {landlordName} <span className="text-ink-500">· owner’s signature</span>
            </div>
            <div className="font-bangla text-xs text-ink-500">বাড়িওয়ালার স্বাক্ষর</div>
          </div>
        </footer>
        <p className="mt-8 border-t border-ink-100 pt-4 text-[12px] leading-relaxed text-ink-500">
          Issued under section 13 of the Premises Rent Control Act 1991 (বাড়ী ভাড়া নিয়ন্ত্রণ আইন, ১৯৯১, ধারা ১৩).
        </p>
      </article>
    </div>
  );
}

function Row({ en, bn, value, sub }: { en: string; bn: string; value: string; sub?: string }) {
  return (
    <div>
      <dt className="text-xs text-ink-500">
        {en} <span className="font-bangla">/ {bn}</span>
      </dt>
      <dd className="mt-0.5 font-medium text-ink-900">{value || "—"}</dd>
      {sub && <dd className="font-bangla text-[13px] text-ink-500">{sub}</dd>}
    </div>
  );
}
