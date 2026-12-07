import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { isValidObjectId } from "mongoose";
import { PartyCard } from "@/components/party-card";
import { requireSide, requireUser } from "@/lib/auth";
import { agentFeeOf, canonicalTerms, tenancyEnd, verifyAgreement, type SignatureRecord } from "@/lib/agreements";
import { feeRate, feeShares, payerText } from "@/lib/fees";
import { AGREEMENT_STATUS, ELIGIBILITY, type AgreementStatus, type Eligibility } from "@/lib/constants";
import { formatMonth, timeAgo } from "@/lib/format";
import { Agreement, Conversation, Listing, Review, Settlement, Tenancy, User, type AgreementDoc } from "@/lib/models";
import { agreementRole, managesAgreement, recordsOf } from "@/lib/roles-on-record";
import { partyProfile, partyProfiles } from "@/lib/people";
import { trustViewFor } from "@/lib/trust";
import { todayYmd } from "@/lib/tenancy";
import { AgreementView } from "./agreement-client";

export const metadata: Metadata = { title: "Rental agreement" };

const EVENT_LABEL: Record<string, string> = {
  created: "Draft created",
  edited: "Draft edited",
  tenant_set: "Tenant chosen",
  sent: "Sent to tenant",
  withdrawn: "Withdrawn for changes",
  changes_requested: "Tenant asked for changes",
  accepted: "Tenant accepted the terms; text locked",
  signed: "Signed",
  sealed: "Sealed after both signatures",
  cancelled: "Cancelled",
};

export default async function AgreementPage({ params }: PageProps<"/agreements/[id]">) {
  const { id } = await params;
  const user = await requireUser(`/agreements/${id}`);
  if (!isValidObjectId(id)) notFound();
  const a = await Agreement.findById(id).lean<AgreementDoc>();
  if (!a) notFound();
  const role = agreementRole(a, user._id);
  if (!role) notFound();
  const agented = !!a.agent;
  const manages = managesAgreement(a, role);
  if (!manages && a.status === "draft") notFound();
  requireSide(user, role, `/agreements/${id}`);

  const pickingTenant = manages && a.status === "draft";
  const otherId = role === "tenant" ? a.landlord : a.tenant;
  const otherRole = role === "tenant" ? "landlord" : "tenant";
  const [listing, people, myReview, tenancy, candidates, otherProfile, otherTrust, settlement] = await Promise.all([
    Listing.findById(a.listing).select("title").lean(),
    User.find({ _id: { $in: a.events.map((e) => e.by).filter(Boolean) } }).select("name").lean(),
    Review.exists({ agreement: a._id, reviewer: user._id }),
    Tenancy.findOne({ agreement: a._id }).select("status").lean(),
    pickingTenant ? Conversation.find({ listing: a.listing, ...recordsOf(agented ? "agent" : "landlord", user._id) }).sort({ lastMessageAt: -1 }).limit(30).lean() : [],
    otherId ? partyProfile(otherId, otherRole) : null,
    otherId && role !== "agent" ? trustViewFor(user._id, otherId, otherRole) : null,
    agented ? Settlement.findOne({ agreement: a._id }).select("_id").lean() : null,
  ]);
  const candidateProfiles = await partyProfiles(candidates.map((c) => c.tenant), "tenant");
  const names = new Map(people.map((p) => [String(p._id), p.name]));
  const terms = canonicalTerms(a.terms ?? {});
  const block = agented ? (terms.agent ?? null) : null;
  const signatures = (a.signatures ?? []) as unknown as SignatureRecord[];
  const verification = a.contentHash ? verifyAgreement({ ...a, terms: a.terms as unknown as Record<string, unknown>, signatures }) : null;
  const today = todayYmd();

  return (
    <AgreementView
      id={id}
      role={role}
      manages={manages}
      agentCharge={
        block
          ? {
              name: block.name,
              phone: block.phone,
              rate: feeRate(agentFeeOf(block)),
              payer: payerText(agentFeeOf(block)),
              ...feeShares(agentFeeOf(block), terms.monthlyRent, block.capPercent),
            }
          : null
      }
      settlementId={settlement ? String(settlement._id) : null}
      number={a.number}
      status={a.status as AgreementStatus}
      statusLabel={AGREEMENT_STATUS[a.status as AgreementStatus]}
      revision={a.revision}
      listingTitle={listing?.title ?? "Listing removed"}
      listingId={String(a.listing)}
      // The owner has no part in the agent's chat with the tenant.
      conversationId={a.conversation && !(agented && role === "landlord") ? String(a.conversation) : null}
      hasTenant={!!a.tenant}
      terms={terms}
      endDate={terms.startDate ? tenancyEnd(terms) : ""}
      changeRequest={a.changeRequest?.note ? { note: a.changeRequest.note, at: a.changeRequest.at ? new Date(a.changeRequest.at).toISOString() : "" } : null}
      contentHash={a.contentHash}
      seal={a.seal?.hash ? { hash: a.seal.hash, at: a.seal.at ? new Date(a.seal.at).toISOString() : "" } : null}
      verification={verification}
      signatures={signatures.map((s) => ({ party: s.party, name: s.name, phone: agented && s.party === "landlord" && role !== "landlord" ? "" : s.phone, signedAt: new Date(s.signedAt).toISOString(), method: s.method ?? "sms_otp" }))}
      events={a.events.map((e) => ({
        at: new Date(e.at).toISOString(),
        by: e.by ? names.get(String(e.by)) || "" : "ToLet Dhaka",
        label: e.action === "signed" ? `Signed by the ${e.note}` : e.action === "tenant_set" ? `Tenant chosen: ${e.note}` : EVENT_LABEL[e.action] ?? e.action,
        note: ["changes_requested", "cancelled", "withdrawn"].includes(e.action) ? e.note : "",
      }))}
      review={a.status === "executed" && role !== "agent" ? { done: !!myReview, open: !!terms.startDate && terms.startDate <= today, opensOn: terms.startDate } : null}
      tenancy={tenancy ? { status: tenancy.status as "active" | "notice" | "ended" } : null}
      candidates={candidates.map((c) => {
        const p = candidateProfiles.get(String(c.tenant));
        return {
          conversationId: String(c._id),
          name: p?.name ?? "Tenant",
          selected: !!a.conversation && String(a.conversation) === String(c._id),
          detail: [
            c.leadForm?.householdType ? ELIGIBILITY[c.leadForm.householdType as Eligibility] ?? "" : "",
            c.leadForm?.members ? `${c.leadForm.members} people` : "",
            c.leadForm?.moveIn ? `moving ${formatMonth(c.leadForm.moveIn)}` : "",
            `last message ${timeAgo(c.lastMessageAt)}`,
          ]
            .filter(Boolean)
            .join(" · "),
          phoneVerified: !!p?.phoneVerified,
          idVerified: p?.identity === "verified",
        };
      })}
      party={otherProfile ? <PartyCard profile={otherProfile} role={otherRole} trust={otherTrust} /> : null}
    />
  );
}
