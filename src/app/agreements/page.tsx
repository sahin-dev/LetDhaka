import type { Metadata } from "next";
import Link from "next/link";
import { ButtonLink, EmptyState, PageHeader, StatusDot } from "@/components/ui";
import { requireMember } from "@/lib/auth";
import { AGREEMENT_STATUS, type AgreementStatus } from "@/lib/constants";
import { formatBDT, timeAgo } from "@/lib/format";
import { Agreement, Listing } from "@/lib/models";
import { agreementRole, managesAgreement } from "@/lib/roles-on-record";

export const metadata: Metadata = { title: "Agreements" };

const TONE: Record<AgreementStatus, "brand" | "amber" | "neutral" | "red" | "blue"> = {
  draft: "neutral",
  sent: "amber",
  changes_requested: "amber",
  signing: "blue",
  executed: "brand",
  cancelled: "neutral",
};

export default async function AgreementsPage() {
  const { user, mode } = await requireMember("/agreements");
  // An agent's draft is not shown to the owner until it is sent.
  const filter =
    mode === "agent"
      ? { agent: user._id }
      : mode === "landlord"
        ? { landlord: user._id, $or: [{ agent: null }, { status: { $ne: "draft" } }] }
        : { tenant: user._id, status: { $ne: "draft" } };
  const preparing = mode !== "tenant";
  const items = await Agreement.find(filter)
    .sort({ updatedAt: -1 })
    .limit(100)
    .select("number status listing landlord tenant agent terms.landlordName terms.tenantName terms.monthlyRent terms.startDate updatedAt signatures.party")
    .lean();
  const listings = await Listing.find({ _id: { $in: items.map((a) => a.listing) } }).select("title").lean();
  const lMap = new Map(listings.map((l) => [String(l._id), l.title]));

  return (
    <div className="container-page py-10">
      <PageHeader
        title="Rental agreements"
        subtitle={
          mode === "agent"
            ? "Prepare agreements for the homes you manage. The owner and the tenant sign; you cannot sign for either."
            : mode === "landlord"
              ? "Prepare an agreement for a tenant, send it for review, and sign with a code sent to your phone. Once both sign, the text is locked and the home is marked as rented."
              : "Agreements sent to you. Review the terms, ask for changes, and sign with a code sent to your phone."
        }
        actions={preparing ? <ButtonLink href="/agreements/new" variant="dark">Prepare an agreement</ButtonLink> : undefined}
      />
      <div className="mt-8">
        {items.length === 0 ? (
          <EmptyState
            title="No agreements yet"
            body={
              preparing
                ? "Prepare one from the dashboard or from a chat with a tenant."
                : "When an agreement is sent to you for review, it appears here."
            }
          />
        ) : (
          <ul className="divide-y divide-ink-100 rounded-xl border border-ink-200 bg-white">
            {items.map((a) => {
              const role = agreementRole(a, user._id)!;
              const mySig = (a.signatures as { party: string }[] | undefined)?.some((s) => s.party === role);
              const st = a.status as AgreementStatus;
              const action =
                (st === "sent" && role === "tenant" && "Review needed") ||
                (st === "changes_requested" && managesAgreement(a, role) && "Tenant asked for changes") ||
                (st === "signing" && role !== "agent" && !mySig && "Your signature needed") ||
                null;
              return (
                <li key={String(a._id)}>
                  <Link href={`/agreements/${a._id}`} className="flex flex-wrap items-center gap-4 px-5 py-4 transition-colors hover:bg-ink-50">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                        <span className="num font-mono text-[13px] text-ink-500">{a.number}</span>
                        <StatusDot tone={action ? "red" : TONE[st] === "brand" ? "brand" : TONE[st] === "amber" ? "amber" : TONE[st] === "blue" ? "blue" : "neutral"}>
                          {action ?? AGREEMENT_STATUS[st]}
                        </StatusDot>
                      </div>
                      <div className="mt-1 truncate text-sm text-ink-800">
                        {lMap.get(String(a.listing)) ?? "Listing removed"} · {role === "tenant" ? `Owner: ${a.terms?.landlordName || "—"}` : `Tenant: ${a.terms?.tenantName || "—"}`}
                      </div>
                    </div>
                    <div className="text-right text-sm">
                      <div className="num font-medium text-ink-900">{formatBDT(a.terms?.monthlyRent ?? 0)}/month</div>
                      <div className="text-xs text-ink-500">Updated {timeAgo(a.updatedAt)}</div>
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
