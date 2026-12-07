import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { isValidObjectId } from "mongoose";
import { ListingWizard } from "@/app/dashboard/listings/listing-wizard";
import { Notice } from "@/components/ui";
import { requireAgent } from "@/lib/agent-page";
import { maxFeePercent } from "@/lib/agents";
import { plainFee } from "@/lib/fees";
import { Listing, type ListingDoc } from "@/lib/models";
import { wizardState } from "@/lib/wizard-state";

export const metadata: Metadata = { title: "Edit listing" };

export default async function AgentEditListingPage({ params }: PageProps<"/agent/listings/[id]/edit">) {
  const { id } = await params;
  const { user, profile } = await requireAgent(`/agent/listings/${id}/edit`);
  if (!isValidObjectId(id)) notFound();
  const l = await Listing.findById(id).lean<ListingDoc>();
  if (!l || String(l.agent) !== String(user._id)) notFound();
  const fee = plainFee(l.agentFee);
  const covered = (profile.areas as string[]).includes(l.area);

  return (
    <div className="container-page py-10">
      <h1 className="text-[28px] font-semibold tracking-[-0.02em] sm:text-[32px]">Edit listing</h1>
      <p className="mt-1.5 text-[15px] text-ink-500">Changing the address, or raising what the owner pays, asks the owner to confirm again.</p>
      {!covered && (
        <Notice tone="amber" className="mt-6">
          This home is in an area that is no longer on your account, so changes cannot be saved.
        </Notice>
      )}
      <div className="mt-8">
        <ListingWizard
          mode="edit"
          listingId={id}
          initial={{ ...wizardState(l), agentFee: fee ?? undefined }}
          agent={{ areas: [...(profile.areas as string[])], maxPercent: maxFeePercent(), defaultFee: fee }}
        />
      </div>
    </div>
  );
}
