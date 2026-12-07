import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { isValidObjectId } from "mongoose";
import { ActionButton } from "@/components/action-button";
import { AgentCard } from "@/components/agent-card";
import { ButtonLink, Notice, PageHeader } from "@/components/ui";
import { publicAgent } from "@/lib/agent-public";
import { maxFeePercent } from "@/lib/agents";
import { requireSide, requireUser } from "@/lib/auth";
import { MANDATE_STATUS, type MandateStatus } from "@/lib/constants";
import { feeRate, feeShares, payerText, plainFee } from "@/lib/fees";
import { formatBDT, formatDate } from "@/lib/format";
import { toDTO } from "@/lib/listings";
import { Listing, Mandate, type ListingDoc } from "@/lib/models";
import { sameId } from "@/lib/roles-on-record";

export const metadata: Metadata = { title: "Agent request" };

/** Where an owner checks what an agent wants to publish about their home, and says yes or no. */
export default async function MandatePage({ params }: PageProps<"/mandates/[id]">) {
  const { id } = await params;
  const user = await requireUser(`/mandates/${id}`);
  if (!isValidObjectId(id)) notFound();
  const m = await Mandate.findById(id).lean();
  const asOwner = !!m && sameId(m.owner, user._id);
  const asAgent = !!m && sameId(m.agent, user._id);
  if (!m || (!asOwner && !asAgent)) notFound();
  requireSide(user, asOwner ? "landlord" : "agent", `/mandates/${id}`);

  const [doc, agent] = await Promise.all([Listing.findById(m.listing).lean<ListingDoc>(), publicAgent(m.agent)]);
  const l = doc ? toDTO(doc, { privileged: true }) : null;
  const fee = plainFee(m.fee);
  const shares = fee && l ? feeShares(fee, l.rent, maxFeePercent()) : null;
  const waiting = m.status === "pending" && m.open;
  const again = waiting && !!m.confirmedAt;

  return (
    <div className="container-page max-w-2xl py-10">
      <PageHeader
        title={asOwner ? (again ? "Your agent changed the listing" : "An agent wants to let your home") : "Request to the owner"}
        subtitle={waiting ? (asOwner ? "Check the details. Nothing goes live unless you agree." : `Waiting for ${m.ownerName} to answer.`) : `${MANDATE_STATUS[m.status as MandateStatus]}${m.endedAt ? ` on ${formatDate(m.endedAt)}` : m.confirmedAt ? ` on ${formatDate(m.confirmedAt)}` : ""}`}
      />

      {l ? (
        <div className="card mt-6 overflow-hidden">
          {l.images[0] && <img src={l.images[0]} alt="" className="aspect-[16/9] w-full object-cover" />}
          <div className="p-5">
            <Link href={`/listings/${l.id}`} className="font-semibold text-ink-900 hover:underline">
              {l.title}
            </Link>
            <dl className="mt-3">
              <div className="kv">
                <dt>Address</dt>
                <dd>{[l.buildingName, l.houseNo, l.road, l.block && `Block ${l.block}`, l.areaName].filter(Boolean).join(", ")}</dd>
              </div>
              <div className="kv">
                <dt>Monthly rent</dt>
                <dd className="num">{formatBDT(l.rent)}</dd>
              </div>
              <div className="kv">
                <dt>Advance</dt>
                <dd className="num">{l.advanceMonths} months</dd>
              </div>
              {fee && shares && (
                <>
                  <div className="kv">
                    <dt>Agent’s charge</dt>
                    <dd className="num">
                      {formatBDT(shares.amount)} ({feeRate(fee)}, {payerText(fee)})
                    </dd>
                  </div>
                  <div className="kv !border-ink-900">
                    <dt className="!font-medium !text-ink-900">{asOwner ? "You would pay" : "The owner would pay"}</dt>
                    <dd className="num !font-semibold">{formatBDT(shares.owner)}</dd>
                  </div>
                </>
              )}
            </dl>
            {fee?.type === "percent" && <p className="mt-2 text-xs text-ink-500">The final amount is worked out from the rent in the signed agreement.</p>}
          </div>
        </div>
      ) : (
        <Notice tone="amber" className="mt-6">
          The listing has been removed.
        </Notice>
      )}

      {asOwner && agent && <AgentCard agent={agent} className="mt-4" />}

      {waiting && asOwner && (
        <>
          <div className="mt-6 rounded-xl border border-ink-200 bg-white p-5 text-sm leading-relaxed text-ink-700">
            <div className="font-semibold text-ink-900">If you confirm</div>
            <ul className="mt-2 list-disc space-y-1 pl-5">
              <li>The agent publishes the listing, answers tenants and arranges visits. Your name and number are not shown.</li>
              <li>The agent prepares the agreement. It is between you and the tenant, and only you can sign it for the owner.</li>
              <li>Your share of the charge is due only after both sides sign.</li>
              <li>You can end the arrangement at any time from your dashboard.</li>
            </ul>
          </div>
          <div className="mt-5 flex flex-wrap gap-3">
            <ActionButton
              url={`/api/mandates/${m._id}`}
              body={{ action: "confirm" }}
              done="Confirmed. The agent can now manage the listing."
              redirect="/dashboard#agents"
              variant="dark"
              size="lg"
              confirm={{ title: "Allow this agent?", text: "Confirm that this is your home, the details are correct and you accept the charge shown.", action: "I confirm" }}
            >
              Yes, this is my home. Allow it
            </ActionButton>
            <ActionButton
              url={`/api/mandates/${m._id}`}
              body={{ action: "decline" }}
              done="Declined"
              redirect="/dashboard"
              size="lg"
              confirm={{ title: "Decline this request?", text: "Nothing will be published for this agent.", action: "Decline" }}
              note={{ field: "reason", label: "Reason (optional)" }}
              check={{ field: "block", label: "Do not let any agent send me requests again" }}
            >
              No, decline
            </ActionButton>
          </div>
        </>
      )}

      {asAgent && waiting && (
        <div className="mt-6 flex flex-wrap gap-3">
          <ActionButton url={`/api/mandates/${m._id}`} body={{ action: "resend" }} done="Request sent again" variant="dark">
            Send the request again
          </ActionButton>
          <ActionButton url={`/api/mandates/${m._id}`} body={{ action: "end" }} done="Request withdrawn" redirect="/agent/listings" confirm={{ title: "Withdraw this request?", text: m.confirmedAt ? "The listing goes back to the owner." : "The listing will be closed.", action: "Withdraw" }}>
            Withdraw
          </ActionButton>
        </div>
      )}

      {!waiting && (
        <div className="mt-6">
          <ButtonLink href={asOwner ? "/dashboard#agents" : "/agent/listings"} variant="secondary">
            Back to your {asOwner ? "dashboard" : "listings"}
          </ButtonLink>
        </div>
      )}
    </div>
  );
}
