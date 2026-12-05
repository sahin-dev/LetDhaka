import type { Metadata } from "next";
import Link from "next/link";
import { ButtonLink, EmptyState, PageHeader, StatusDot } from "@/components/ui";
import { requireMember } from "@/lib/auth";
import { AGREEMENT_STATUS, type AgreementStatus } from "@/lib/constants";
import { formatBDT, timeAgo } from "@/lib/format";
import { Agreement, Listing } from "@/lib/models";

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
  const items = await Agreement.find(mode === "landlord" ? { landlord: user._id } : { tenant: user._id, status: { $ne: "draft" } })
    .sort({ updatedAt: -1 })
    .limit(100)
    .select("number status listing landlord tenant terms.landlordName terms.tenantName terms.monthlyRent terms.startDate updatedAt signatures.party")
    .lean();
  const listings = await Listing.find({ _id: { $in: items.map((a) => a.listing) } }).select("title").lean();
  const lMap = new Map(listings.map((l) => [String(l._id), l.title]));

  return (
    <div className="container-page py-10">
      <PageHeader
        title="Rental agreements"
        subtitle={
          mode === "landlord"
            ? "Prepare an agreement for a tenant, send it for review, and sign with a code sent to your phone. Once both sign, the text is locked and the home is marked as rented."
            : "Agreements owners have sent you. Review the terms, ask for changes, and sign with a code sent to your phone."
        }
        actions={mode === "landlord" ? <ButtonLink href="/agreements/new" variant="dark">Prepare an agreement</ButtonLink> : undefined}
      />
      <div className="mt-8">
        {items.length === 0 ? (
          <EmptyState
            title="No agreements yet"
            body={
              mode === "landlord"
                ? "Prepare one from the dashboard or from a chat with a tenant."
                : "When an owner sends you an agreement to review, it appears here."
            }
          />
        ) : (
          <ul className="divide-y divide-ink-100 rounded-xl border border-ink-200 bg-white">
            {items.map((a) => {
              const asLandlord = String(a.landlord) === String(user._id);
              const mySig = (a.signatures as { party: string }[] | undefined)?.some((s) => s.party === (asLandlord ? "landlord" : "tenant"));
              const st = a.status as AgreementStatus;
              const action =
                (st === "sent" && !asLandlord && "Review needed") ||
                (st === "changes_requested" && asLandlord && "Tenant asked for changes") ||
                (st === "signing" && !mySig && "Your signature needed") ||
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
                        {lMap.get(String(a.listing)) ?? "Listing removed"} · {asLandlord ? `Tenant: ${a.terms?.tenantName || "—"}` : `Owner: ${a.terms?.landlordName || "—"}`}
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
