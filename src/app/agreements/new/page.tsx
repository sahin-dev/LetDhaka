import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { ButtonLink, EmptyState, PageHeader } from "@/components/ui";
import { requireMember, requireMode } from "@/lib/auth";
import { LISTING_STATUS, type ListingStatus } from "@/lib/constants";
import { formatBDT } from "@/lib/format";
import { getArea } from "@/lib/areas";
import { Agreement, Conversation, Listing } from "@/lib/models";
import { listingsOf, recordsOf } from "@/lib/roles-on-record";
import { StartAgreementButton } from "./start-button";

export const metadata: Metadata = { title: "Prepare an agreement" };

export default async function NewAgreementPage({ searchParams }: PageProps<"/agreements/new">) {
  const { user, mode: current } = await requireMember("/agreements/new");
  // Owners and agents prepare agreements; from the tenant account, offer the switch.
  if (current === "tenant") await requireMode("landlord", "/agreements/new");
  const mode = current === "agent" ? "agent" : "landlord";
  const listHref = mode === "agent" ? "/agent/listings/new" : "/dashboard/listings/new";
  const { listing: preselect } = await searchParams;
  const listings = await Listing.find({ ...listingsOf(mode, user._id), status: { $in: ["live", "paused", "expired", "rented"] } })
    .select("title images area rent status")
    .sort({ updatedAt: -1 })
    .lean();
  const ids = listings.map((l) => l._id);
  const [drafts, enquiries] = await Promise.all([
    Agreement.find({ ...(mode === "agent" ? { agent: user._id } : { landlord: user._id, agent: null }), listing: { $in: ids }, status: { $in: ["draft", "sent", "changes_requested", "signing"] } })
      .select("listing number status terms.tenantName")
      .lean(),
    Conversation.aggregate<{ _id: unknown; n: number }>([{ $match: { ...recordsOf(mode, user._id), listing: { $in: ids } } }, { $group: { _id: "$listing", n: { $sum: 1 } } }]),
  ]);
  const eMap = new Map(enquiries.map((e) => [String(e._id), e.n]));

  return (
    <div className="container-page max-w-4xl py-10">
      <Link href="/agreements" className="inline-flex items-center gap-1 text-sm text-ink-500 hover:text-ink-900">
        <ArrowLeft className="h-4 w-4" /> Agreements
      </Link>
      <div className="mt-4">
        <PageHeader
          title="Prepare a rental agreement"
          subtitle="Pick the home. We fill in the address, rent, deposit and standard clauses from your listing. You can edit everything and choose the tenant before sending it."
        />
      </div>

      {listings.length === 0 ? (
        <EmptyState
          className="mt-8"
          title={mode === "agent" ? "List a home first" : "List your property first"}
          body="Agreements are prepared from a listing, so the address and terms match what tenants saw."
          action={<ButtonLink href={listHref}>List a property</ButtonLink>}
        />
      ) : (
        <ol className="mt-8 divide-y divide-ink-100 rounded-xl border border-ink-200 bg-white">
          {listings.map((l) => {
            const id = String(l._id);
            const open = drafts.filter((d) => String(d.listing) === id);
            const n = eMap.get(id) ?? 0;
            return (
              <li key={id} className={preselect === id ? "bg-brand-50/50" : undefined}>
                <div className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:p-5">
                  <div className="flex min-w-0 flex-1 items-center gap-4">
                    <div className="h-16 w-20 shrink-0 overflow-hidden rounded-md bg-ink-100">
                      {l.images?.[0]?.url && <img src={l.images[0].url.replace("w=1400", "w=240")} alt="" className="h-full w-full object-cover" />}
                    </div>
                    <div className="min-w-0">
                      <div className="truncate font-medium text-ink-900">{l.title}</div>
                      <div className="text-[13px] text-ink-500">
                        {getArea(l.area)?.name} · {formatBDT(l.rent)}/month · {LISTING_STATUS[l.status as ListingStatus]} · {n} {n === 1 ? "enquiry" : "enquiries"}
                      </div>
                      {open.length > 0 && (
                        <div className="mt-1 flex flex-wrap gap-x-3 text-[13px]">
                          {open.map((d) => (
                            <Link key={String(d._id)} href={`/agreements/${d._id}`} className="link">
                              {d.number} · {d.terms?.tenantName || "no tenant yet"}
                            </Link>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                  <StartAgreementButton listingId={id} />
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
