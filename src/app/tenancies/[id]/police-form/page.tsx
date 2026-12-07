import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { isValidObjectId } from "mongoose";
import { ArrowLeft } from "lucide-react";
import { ButtonLink, Notice } from "@/components/ui";
import { managingAgent } from "@/lib/agent-public";
import { requireSide, requireUser } from "@/lib/auth";
import { MARITAL_STATUS, type MaritalStatus } from "@/lib/constants";
import { formatPhone } from "@/lib/format";
import { decryptNid, openJson } from "@/lib/identity";
import { Agreement, Listing, Tenancy, User, type TenancyDoc } from "@/lib/models";
import { blankPoliceForm, type PoliceForm } from "@/lib/police-form";
import { bnDigits } from "@/lib/rent";
import { todayYmd } from "@/lib/tenancy";
import { PrintButton } from "../rent-client";
import { FiledForm, PoliceFormEditor } from "./form-client";

export const metadata: Metadata = { title: "Tenant information form" };

const long = (ymd: string) => (ymd ? new Date(`${ymd}T06:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }) : "");

export default async function PoliceFormPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ edit?: string }> }) {
  const { id } = await params;
  const { edit } = await searchParams;
  const user = await requireUser(`/tenancies/${id}/police-form`);
  if (!isValidObjectId(id)) notFound();
  const t = await Tenancy.findById(id).select("+policeForm.sealed").lean<TenancyDoc>();
  if (!t) notFound();
  const role = String(t.landlord) === String(user._id) ? "landlord" : String(t.tenant) === String(user._id) ? "tenant" : null;
  if (!role) notFound();
  requireSide(user, role, `/tenancies/${id}/police-form`);

  const saved = openJson<PoliceForm>(t.policeForm?.sealed);
  const back = (
    <Link href={`/tenancies/${id}`} className="inline-flex items-center gap-1.5 text-sm text-ink-500 hover:text-ink-900 print:hidden">
      <ArrowLeft className="h-4 w-4" /> Tenancy
    </Link>
  );

  /* ---------- Tenant filling it in ---------- */
  if (role === "tenant" && (edit || !saved) && t.status !== "ended") {
    let initial = saved;
    if (!initial) {
      const me = await User.findById(user._id).select("name phone identity.fullName identity.dateOfBirth +identity.nidEncrypted").lean();
      const nid = me?.identity?.nidEncrypted ? decryptNid(me.identity.nidEncrypted) ?? "" : "";
      initial = blankPoliceForm({ fullName: me?.identity?.fullName || me?.name || "", dateOfBirth: me?.identity?.dateOfBirth || "", nid });
    }
    return (
      <div className="container-page max-w-3xl py-10">
        {back}
        <header className="mt-4 border-b border-ink-200 pb-6">
          <h1 className="font-serif text-[30px] leading-tight text-ink-900">Tenant information form</h1>
          <div className="font-bangla text-lg text-ink-600">ভাড়াটিয়া তথ্য ফরম</div>
          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-ink-600">
            Dhaka Metropolitan Police ask every owner to file this form at the local thana for each new tenant. Fill it in once here; your owner prints it, signs
            it and hands it in. Bring a passport-size photo for the printed copy.
          </p>
        </header>
        <div className="mt-8">
          <PoliceFormEditor tenancyId={id} initial={initial} />
        </div>
      </div>
    );
  }

  /* ---------- Printable copy ---------- */
  if (!saved) {
    return (
      <div className="container-page max-w-3xl py-10">
        {back}
        <Notice className="mt-6" title="Your tenant has not filled in the form yet">
          You are told as soon as they do.
        </Notice>
      </div>
    );
  }

  const [listing, agreement, landlord, tenant] = await Promise.all([
    Listing.findById(t.listing).select("area houseNo road block buildingName").lean(),
    Agreement.findById(t.agreement).select("terms.propertyAddress terms.landlordName").lean(),
    User.findById(t.landlord).select("name phone").lean(),
    User.findById(t.tenant).select("phone").lean(),
  ]);
  const f = saved;
  const hideOwnerPhone = role === "tenant" && !!(await managingAgent(t))?.current;
  const pf = t.policeForm;
  const today = todayYmd();

  return (
    <div className="container-page max-w-4xl py-10 print:max-w-none print:py-0">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        {back}
        <div className="flex gap-2">
          {role === "tenant" && t.status !== "ended" && (
            <ButtonLink href={`?edit=1`} variant="secondary" size="sm">
              Edit
            </ButtonLink>
          )}
          <PrintButton label="Print" />
        </div>
      </div>

      {role === "landlord" && (
        <div className="mt-6 rounded-xl border border-ink-200 bg-white p-5 print:hidden">
          {pf?.filedOn ? (
            <p className="text-sm text-ink-700">
              Filed at <span className="font-medium">{pf.thana}</span> thana on {long(pf.filedOn)}. If your tenant updates the form you will be asked to file the new copy.
            </p>
          ) : (
            <>
              <p className="mb-3 text-sm text-ink-700">Print this form, attach your tenant’s photo, sign it and hand it to your thana. Then record it here.</p>
              <FiledForm tenancyId={id} today={today} thana={pf?.thana ?? ""} />
            </>
          )}
        </div>
      )}

      <article className="mt-6 rounded-xl border border-ink-300 bg-white p-8 text-[13px] sm:p-10 print:mt-0 print:rounded-none print:border-0 print:p-0">
        <header className="flex items-start justify-between gap-6 border-b-2 border-ink-900 pb-4">
          <div>
            <div className="font-bangla text-xl font-semibold text-ink-900">ভাড়াটিয়া তথ্য ফরম</div>
            <h1 className="text-base font-semibold text-ink-900">Tenant information form · Dhaka Metropolitan Police</h1>
            <p className="mt-1 text-ink-500">
              Thana: {pf?.thana || "____________________"} · Moving in: {long(t.startDate)} <span className="font-bangla">({bnDigits(t.startDate.split("-").reverse().join("/"))})</span>
            </p>
          </div>
          <div className="flex h-32 w-26 shrink-0 items-center justify-center border border-dashed border-ink-400 text-center text-[11px] leading-tight text-ink-500">
            Passport-size
            <br />
            photo
            <br />
            <span className="font-bangla">ছবি</span>
          </div>
        </header>

        <Block title="Tenant" bn="ভাড়াটিয়া">
          <F en="Name" bn="নাম" v={f.fullName} />
          <F en="Father’s name" bn="পিতার নাম" v={f.fatherName} />
          <F en="Mother’s name" bn="মাতার নাম" v={f.motherName} />
          <F en="Date of birth" bn="জন্ম তারিখ" v={long(f.dateOfBirth)} />
          <F en="Marital status" bn="বৈবাহিক অবস্থা" v={MARITAL_STATUS[f.maritalStatus as MaritalStatus]} />
          <F en="Occupation" bn="পেশা" v={f.occupation} />
          <F en="Workplace" bn="কর্মস্থল" v={f.workplace} wide />
          <F en="NID no." bn="জাতীয় পরিচয়পত্র নং" v={f.nid} mono />
          <F en="Passport no." bn="পাসপোর্ট নং" v={f.passportNo} mono />
          <F en="Mobile" bn="মোবাইল" v={tenant?.phone ? formatPhone(tenant.phone) : ""} mono />
          <F en="Email" bn="ই-মেইল" v={f.email} />
          <F en="Permanent address" bn="স্থায়ী ঠিকানা" v={f.permanentAddress} wide />
          <F en="Present address (this home)" bn="বর্তমান ঠিকানা" v={agreement?.terms?.propertyAddress || ""} wide />
        </Block>

        <Block title="Emergency contact" bn="জরুরি যোগাযোগ">
          <F en="Name" bn="নাম" v={f.emergency.name} />
          <F en="Relation" bn="সম্পর্ক" v={f.emergency.relation} />
          <F en="Mobile" bn="মোবাইল" v={f.emergency.phone} mono />
          <F en="Address" bn="ঠিকানা" v={f.emergency.address} />
        </Block>

        <section className="mt-5 break-inside-avoid">
          <h2 className="border-b border-ink-300 pb-1 font-semibold text-ink-900">
            Household members <span className="font-bangla font-normal text-ink-500">/ সঙ্গে বসবাসকারী সদস্য</span>
          </h2>
          {f.members.length === 0 ? (
            <p className="py-2 text-ink-500">None. The tenant lives alone.</p>
          ) : (
            <table className="mt-1 w-full">
              <thead>
                <tr className="text-left text-[11px] text-ink-500">
                  <th className="py-1 font-medium">Name / নাম</th>
                  <th className="py-1 font-medium">Age / বয়স</th>
                  <th className="py-1 font-medium">Relation / সম্পর্ক</th>
                  <th className="py-1 font-medium">Occupation / পেশা</th>
                  <th className="py-1 font-medium">Mobile / মোবাইল</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink-100">
                {f.members.map((m, i) => (
                  <tr key={i}>
                    <td className="py-1.5 text-ink-900">{m.name}</td>
                    <td className="num py-1.5">{m.age ?? ""}</td>
                    <td className="py-1.5">{m.relation}</td>
                    <td className="py-1.5">{m.occupation}</td>
                    <td className="num py-1.5">{m.phone}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        <Block title="House help" bn="গৃহকর্মী">
          {f.houseHelp ? (
            <>
              <F en="Name" bn="নাম" v={f.houseHelp.name} />
              <F en="NID no." bn="জাতীয় পরিচয়পত্র নং" v={f.houseHelp.nid} mono />
              <F en="Mobile" bn="মোবাইল" v={f.houseHelp.phone} mono />
              <F en="Permanent address" bn="স্থায়ী ঠিকানা" v={f.houseHelp.permanentAddress} />
            </>
          ) : (
            <p className="text-ink-500 sm:col-span-2">None.</p>
          )}
        </Block>

        <Block title="Driver" bn="ড্রাইভার">
          {f.driver ? (
            <>
              <F en="Name" bn="নাম" v={f.driver.name} />
              <F en="NID no." bn="জাতীয় পরিচয়পত্র নং" v={f.driver.nid} mono />
              <F en="Mobile" bn="মোবাইল" v={f.driver.phone} mono />
              <F en="Permanent address" bn="স্থায়ী ঠিকানা" v={f.driver.permanentAddress} />
            </>
          ) : (
            <p className="text-ink-500 sm:col-span-2">None.</p>
          )}
        </Block>

        <Block title="Previous home" bn="পূর্ববর্তী বাসা">
          <F en="Previous landlord" bn="পূর্ববর্তী বাড়িওয়ালার নাম" v={f.previousLandlord.name} />
          <F en="Their mobile" bn="মোবাইল" v={f.previousLandlord.phone} mono />
          <F en="Previous address" bn="পূর্ববর্তী ঠিকানা" v={f.previousLandlord.address} wide />
          <F en="Reason for moving" bn="বাসা ছাড়ার কারণ" v={f.leavingReason} wide />
        </Block>

        <Block title="Owner" bn="বাড়িওয়ালা">
          <F en="Name" bn="নাম" v={agreement?.terms?.landlordName || landlord?.name || ""} />
          <F en="Mobile" bn="মোবাইল" v={landlord?.phone && !hideOwnerPhone ? formatPhone(landlord.phone) : ""} mono />
          <F
            en="House / road / area"
            bn="বাড়ি / রোড / এলাকা"
            v={[listing?.buildingName, listing?.houseNo, listing?.road, listing?.block && `Block ${listing.block}`].filter(Boolean).join(", ")}
            wide
          />
        </Block>

        <footer className="mt-10 grid grid-cols-2 gap-10 break-inside-avoid">
          {["Tenant’s signature / ভাড়াটিয়ার স্বাক্ষর", "Owner’s signature / বাড়িওয়ালার স্বাক্ষর"].map((s) => (
            <div key={s}>
              <div className="h-12 border-b border-ink-500" />
              <div className="mt-1 text-ink-600">{s}</div>
              <div className="mt-0.5 text-[11px] text-ink-500">Date / তারিখ: ____________</div>
            </div>
          ))}
        </footer>
        <p className="mt-6 text-[11px] leading-relaxed text-ink-500">
          Prepared on ToLet Dhaka from details the tenant entered. If your thana uses a different printed form, copy these details onto it.
        </p>
      </article>
    </div>
  );
}

function Block({ title, bn, children }: { title: string; bn: string; children: React.ReactNode }) {
  return (
    <section className="mt-5 break-inside-avoid">
      <h2 className="border-b border-ink-300 pb-1 font-semibold text-ink-900">
        {title} <span className="font-bangla font-normal text-ink-500">/ {bn}</span>
      </h2>
      <dl className="mt-1 grid gap-x-8 sm:grid-cols-2 print:grid-cols-2">{children}</dl>
    </section>
  );
}

function F({ en, bn, v, wide, mono }: { en: string; bn: string; v: string; wide?: boolean; mono?: boolean }) {
  return (
    <div className={wide ? "flex gap-3 border-b border-dotted border-ink-200 py-1.5 sm:col-span-2 print:col-span-2" : "flex gap-3 border-b border-dotted border-ink-200 py-1.5"}>
      <dt className="w-40 shrink-0 text-ink-500">
        {en} <span className="font-bangla">/ {bn}</span>
      </dt>
      <dd className={mono ? "num min-w-0 font-mono text-ink-900" : "min-w-0 text-ink-900"}>{v || "—"}</dd>
    </div>
  );
}
