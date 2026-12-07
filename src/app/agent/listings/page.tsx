import type { Metadata } from "next";
import { ButtonLink, EmptyState, PageHeader } from "@/components/ui";
import { requireAgent } from "@/lib/agent-page";
import { expireStale } from "@/lib/listings";
import { Listing, type ListingDoc } from "@/lib/models";
import { AgentListingRows } from "./rows";

export const metadata: Metadata = { title: "My listings" };

export default async function AgentListingsPage() {
  const { user } = await requireAgent("/agent/listings");
  await expireStale();
  const docs = await Listing.find({ agent: user._id }).sort({ updatedAt: -1 }).limit(200).lean<ListingDoc[]>();

  return (
    <div className="container-page max-w-4xl py-10">
      <PageHeader
        title="Listings"
        subtitle="Homes you manage for their owners."
        actions={
          <ButtonLink href="/agent/listings/new" variant="dark">
            List a home
          </ButtonLink>
        }
      />
      <div className="mt-6">
        {docs.length ? (
          <AgentListingRows agentId={user._id} docs={docs} />
        ) : (
          <EmptyState title="No listings yet" body="List a home for an owner in one of your areas. It goes live after the owner confirms." action={<ButtonLink href="/agent/listings/new">List a home</ButtonLink>} />
        )}
      </div>
    </div>
  );
}
