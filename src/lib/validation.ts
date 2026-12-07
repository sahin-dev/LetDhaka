import { z } from "zod";
import { AREA_BY_SLUG } from "./areas";
import { ELIGIBILITY_KEYS, FACILITY_KEYS, UNIT_TYPE_KEYS } from "./constants";

const imageUrl = z
  .string()
  .refine((u) => /^\/api\/media\/[a-f0-9]{24}$/.test(u) || u.startsWith("https://images.unsplash.com/"), "Invalid image");

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);

export const ListingInput = z
  .object({
    title: z.string().trim().min(10, "Title should be at least 10 characters").max(120),
    description: z.string().trim().max(3000).default(""),
    type: z.enum(UNIT_TYPE_KEYS),
    area: z.string().refine((s) => AREA_BY_SLUG.has(s), "Choose an area"),
    buildingName: z.string().trim().max(80).default(""),
    landmark: z.string().trim().max(100).default(""),
    houseNo: z.string().trim().max(40).default(""),
    road: z.string().trim().max(80).default(""),
    block: z.string().trim().max(20).default(""),
    lat: z.number().min(23.6).max(24.0),
    lng: z.number().min(90.2).max(90.6),
    bedrooms: z.number().int().min(0).max(10),
    bathrooms: z.number().int().min(0).max(10),
    balconies: z.number().int().min(0).max(6),
    sizeSqft: z.number().int().min(50).max(50000).nullable(),
    floor: z.number().int().min(0).max(60).nullable(),
    totalFloors: z.number().int().min(1).max(60).nullable(),
    furnishing: z.enum(["unfurnished", "semi", "furnished"]),
    rent: z.number().int().min(1000, "Rent must be at least ৳1,000").max(2_000_000),
    advanceMonths: z.number().int().min(0).max(12),
    serviceCharge: z.number().int().min(0).max(500_000),
    utilityEstimate: z.number().int().min(0).max(200_000),
    gas: z.enum(["line", "cylinder", "none"]),
    electricity: z.enum(["prepaid", "postpaid", "included"]),
    negotiable: z.boolean(),
    availableFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    minStayMonths: z.number().int().min(1).max(60),
    eligibility: z.array(z.enum(ELIGIBILITY_KEYS)).max(6),
    petsAllowed: z.boolean(),
    facilities: z.array(z.enum(FACILITY_KEYS)).max(13),
    images: z
      .array(z.object({ url: imageUrl, hash: z.string().max(64).default("") }))
      .min(3, "Add at least 3 photos")
      .max(20),
    allowCall: z.boolean(),
    callFrom: time,
    callTo: time,
  })
  .refine((v) => v.totalFloors === null || v.floor === null || v.floor <= v.totalFloors, {
    message: "Floor cannot be higher than total floors",
    path: ["floor"],
  });

export type ListingInputT = z.infer<typeof ListingInput>;

export const AgentFeeInput = z.object({
  type: z.enum(["fixed", "percent"]),
  value: z.number().int().min(0).max(2_000_000),
  payer: z.enum(["tenant", "owner", "split"]),
  tenantPortion: z.number().int().min(0).max(100).default(50),
});

/** What an agent adds to a listing: their charge and, when creating it, who the owner is. */
export const AgentListingExtra = z.object({
  agentFee: AgentFeeInput,
  ownerName: z.string().trim().min(2, "Enter the owner’s name").max(80),
  ownerPhone: z.string().trim().min(6).max(20),
});

export function toListingFields(v: ListingInputT) {
  const { lat, lng, allowCall, callFrom, callTo, availableFrom, ...rest } = v;
  return {
    ...rest,
    location: { type: "Point" as const, coordinates: [lng, lat] },
    availableFrom: new Date(`${availableFrom}T00:00:00.000Z`),
    totalMonthlyCost: v.rent + v.serviceCharge + v.utilityEstimate,
    contact: { allowCall, callFrom, callTo },
  };
}
