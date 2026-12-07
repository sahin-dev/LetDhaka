import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { isValidObjectId } from "mongoose";
import { requireMode } from "@/lib/auth";
import { Listing, type ListingDoc } from "@/lib/models";
import { wizardState } from "@/lib/wizard-state";
import { ListingWizard } from "../../listing-wizard";

export const metadata: Metadata = { title: "Edit listing" };

export default async function EditListingPage({ params }: PageProps<"/dashboard/listings/[id]/edit">) {
  const { id } = await params;
  const user = await requireMode("landlord", `/dashboard/listings/${id}/edit`);
  if (!isValidObjectId(id)) notFound();
  const l = await Listing.findById(id).lean<ListingDoc>();
  // A home an agent handles is edited by the agent.
  if (!l || l.agent || String(l.owner) !== String(user._id)) notFound();

  return (
    <div className="container-page py-10">
      <h1 className="text-[28px] font-semibold tracking-[-0.02em] sm:text-[32px]">Edit listing</h1>
      <p className="mt-1.5 text-[15px] text-ink-500">Saving re-runs our automatic checks. Big changes may send the listing for a quick review.</p>
      <div className="mt-8">
        <ListingWizard mode="edit" listingId={id} initial={wizardState(l)} />
      </div>
    </div>
  );
}
