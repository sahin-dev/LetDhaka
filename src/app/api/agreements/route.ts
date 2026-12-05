import { z } from "zod";
import { assertId, authedAs, fail, handler, parseBody } from "@/lib/api";
import { agreementNumber, draftTerms } from "@/lib/agreements";
import { getArea } from "@/lib/areas";
import { ELECTRICITY, FURNISHING, GAS, UNIT_TYPES } from "@/lib/constants";
import { formatPhone } from "@/lib/format";
import { Agreement, Conversation, Listing, User, type ListingDoc } from "@/lib/models";
import { todayYmd } from "@/lib/tenancy";

const Body = z.union([
  z.object({ conversationId: z.string() }),
  z.object({ listingId: z.string(), conversationId: z.string().optional() }),
]);

function termsFromListing(l: ListingDoc, owner: { name: string; phone: string }, tenant: { name: string; phone: string } | null, occupants: number | null) {
  const today = todayYmd();
  const available = new Date(l.availableFrom).toISOString().slice(0, 10);
  const address = [l.buildingName, l.houseNo, l.road, l.block && `Block ${l.block}`, getArea(l.area)?.name, "Dhaka"].filter(Boolean).join(", ");
  const description = [
    UNIT_TYPES[l.type as keyof typeof UNIT_TYPES],
    l.bedrooms ? `${l.bedrooms} bedroom${l.bedrooms > 1 ? "s" : ""}` : "",
    l.bathrooms ? `${l.bathrooms} bathroom${l.bathrooms > 1 ? "s" : ""}` : "",
    l.sizeSqft ? `about ${l.sizeSqft} sq ft` : "",
    l.floor !== null && l.floor !== undefined ? (l.floor === 0 ? "ground floor" : `floor ${l.floor}`) : "",
    FURNISHING[l.furnishing as keyof typeof FURNISHING].toLowerCase(),
  ]
    .filter(Boolean)
    .join(", ");
  const utilities = `${ELECTRICITY[l.electricity as keyof typeof ELECTRICITY]}; ${GAS[l.gas as keyof typeof GAS]}${
    l.utilityEstimate ? `; estimated utilities about ৳${l.utilityEstimate.toLocaleString("en-IN")} a month, paid by the Tenant` : ""
  }.`;
  return draftTerms({
    landlordName: owner.name,
    landlordPhone: formatPhone(owner.phone),
    tenantName: tenant?.name ?? "",
    tenantPhone: tenant ? formatPhone(tenant.phone) : "",
    address,
    description,
    rent: l.rent,
    serviceCharge: l.serviceCharge,
    advanceMonths: l.advanceMonths,
    utilities,
    startDate: available > today ? available : today,
    termMonths: Math.max(12, l.minStayMonths),
    occupants,
  });
}

/**
 * Owner starts a rental agreement, pre-filled from the listing. Either from a chat with a tenant,
 * or from the dashboard for a listing, with the tenant chosen later.
 */
export const POST = handler(async (req) => {
  const user = await authedAs("landlord");
  const body = await parseBody(req, Body);

  let convo = null;
  if (body.conversationId) {
    convo = await Conversation.findById(assertId(body.conversationId)).lean();
    if (!convo || String(convo.landlord) !== String(user._id)) fail(404, "Conversation not found.");
    const existing = await Agreement.findOne({ conversation: convo!._id, status: { $nin: ["cancelled", "executed"] } }).select("_id").lean();
    if (existing) return { id: String(existing._id), existing: true };
  }

  const listingId = convo ? convo.listing : assertId((body as { listingId: string }).listingId);
  const listing = await Listing.findById(listingId).lean<ListingDoc>();
  if (!listing) fail(404, "Listing not found.");
  if (String(listing!.owner) !== String(user._id)) fail(403, "You can only prepare agreements for your own listings.");
  if (["pending", "rejected"].includes(listing!.status)) fail(409, "This listing has not been approved yet.");

  const tenant = convo ? await User.findById(convo.tenant).select("name phone").lean() : null;
  const terms = termsFromListing(listing!, { name: user.name, phone: user.phone }, tenant ? { name: tenant.name, phone: tenant.phone } : null, convo?.leadForm?.members ?? null);

  const a = await Agreement.create({
    number: agreementNumber(),
    listing: listing!._id,
    landlord: user._id,
    tenant: convo?.tenant ?? null,
    conversation: convo?._id ?? null,
    terms,
    events: [{ at: new Date(), by: user._id, action: "created" }],
  });
  return { id: String(a._id), existing: false };
});
