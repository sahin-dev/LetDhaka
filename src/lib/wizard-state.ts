import "server-only";
import type { WizardState } from "@/app/dashboard/listings/listing-wizard";
import type { ListingDoc } from "./models";

/** A saved listing as the listing form's starting values. */
export function wizardState(l: ListingDoc): WizardState {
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

  return initial;
}
