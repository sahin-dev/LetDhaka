import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { isValidObjectId } from "mongoose";
import { requireMode } from "@/lib/auth";
import { Listing, type ListingDoc } from "@/lib/models";
import { ListingWizard, type WizardState } from "../../listing-wizard";

export const metadata: Metadata = { title: "Edit listing" };

export default async function EditListingPage({ params }: PageProps<"/dashboard/listings/[id]/edit">) {
  const { id } = await params;
  const user = await requireMode("landlord", `/dashboard/listings/${id}/edit`);
  if (!isValidObjectId(id)) notFound();
  const l = await Listing.findById(id).lean<ListingDoc>();
  if (!l || String(l.owner) !== String(user._id)) notFound();

  const [lng, lat] = (l.location?.coordinates ?? [90.4026, 23.7808]) as number[];
  const str = (v: number | null | undefined) => (v === null || v === undefined ? "" : String(v));
  const initial: WizardState = {
    type: l.type as WizardState["type"],
    area: l.area,
    buildingName: l.buildingName,
    landmark: l.landmark ?? "",
    houseNo: l.houseNo,
    road: l.road,
    block: l.block,
    lat,
    lng,
    pinMoved: true,
    bedrooms: l.bedrooms,
    bathrooms: l.bathrooms,
    balconies: l.balconies,
    sizeSqft: str(l.sizeSqft),
    floor: str(l.floor),
    totalFloors: str(l.totalFloors),
    furnishing: l.furnishing as WizardState["furnishing"],
    rent: String(l.rent),
    serviceCharge: str(l.serviceCharge),
    utilityEstimate: str(l.utilityEstimate),
    advanceMonths: l.advanceMonths,
    gas: l.gas as WizardState["gas"],
    electricity: l.electricity as WizardState["electricity"],
    negotiable: l.negotiable,
    availableFrom: new Date(l.availableFrom).toISOString().slice(0, 7),
    minStayMonths: l.minStayMonths,
    eligibility: l.eligibility as WizardState["eligibility"],
    petsAllowed: l.petsAllowed,
    facilities: l.facilities as WizardState["facilities"],
    title: l.title,
    description: l.description,
    images: l.images.map((i) => ({ url: i.url, hash: i.hash ?? "" })),
    allowCall: l.contact?.allowCall ?? true,
    callFrom: l.contact?.callFrom ?? "10:00",
    callTo: l.contact?.callTo ?? "20:00",
  };

  return (
    <div className="container-page py-10">
      <h1 className="text-[28px] font-semibold tracking-[-0.02em] sm:text-[32px]">Edit listing</h1>
      <p className="mt-1.5 text-[15px] text-ink-500">Saving re-runs our automatic checks. Big changes may send the listing for a quick review.</p>
      <div className="mt-8">
        <ListingWizard mode="edit" listingId={id} initial={initial} />
      </div>
    </div>
  );
}
