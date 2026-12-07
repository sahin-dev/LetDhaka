import type { Types } from "mongoose";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type MongoQuery = Record<string, any>;
import { AREAS, distanceKm, getArea, searchAreas, commuteMinutes } from "./areas";
import { plainFee, type AgentFee } from "./fees";
import {
  AGENT_PIN_KM,
  ELIGIBILITY,
  FACILITIES,
  LISTING_LIFETIME_DAYS,
  SCAM_PATTERNS,
  type Eligibility,
  type Facility,
  type ListingStatus,
  type UnitType,
} from "./constants";
import { Listing, Notification, SavedSearch, type ListingDoc, type UserDoc } from "./models";
import { parseFilters, type SearchFilters, type SortKey } from "./filters";

export { parseFilters, filtersToQuery, describeFilters } from "./filters";
export type { SearchFilters, SortKey } from "./filters";

/* ------------------------------------------------------------------ */
/* DTO: the only shape of a listing that leaves the server             */
/* ------------------------------------------------------------------ */

export type ListingDTO = {
  id: string;
  status: ListingStatus;
  title: string;
  description: string;
  type: UnitType;
  area: string;
  areaName: string;
  areaNameBn: string;
  buildingName: string;
  landmark: string;
  road: string;
  block: string;
  houseNo?: string;
  lat: number;
  lng: number;
  exactLocation: boolean;
  bedrooms: number;
  bathrooms: number;
  balconies: number;
  sizeSqft: number | null;
  floor: number | null;
  totalFloors: number | null;
  furnishing: "unfurnished" | "semi" | "furnished";
  rent: number;
  advanceMonths: number;
  serviceCharge: number;
  utilityEstimate: number;
  gas: "line" | "cylinder" | "none";
  electricity: "prepaid" | "postpaid" | "included";
  negotiable: boolean;
  totalMonthlyCost: number;
  availableFrom: string;
  minStayMonths: number;
  eligibility: Eligibility[];
  petsAllowed: boolean;
  facilities: Facility[];
  images: string[];
  allowCall: boolean;
  callFrom: string;
  callTo: string;
  /** Managed by an approved agent, who is then the only person a tenant deals with. */
  isAgent: boolean;
  agentFee: AgentFee | null;
  stats: { views: number; saves: number; leads: number };
  qualityScore: number;
  flags?: string[];
  moderationNote?: string;
  /** Taken down by ToLet Dhaka: the owner cannot resume it, only edit it for review. */
  held?: boolean;
  /** Why the listing is held: "admin", "agent" or "mandate". */
  hold?: string | null;
  publishedAt: string | null;
  expiresAt: string | null;
  createdAt: string;
};

/** Deterministic offset of up to ~150 m so the public map never shows the exact building. */
function approximate(id: string, lat: number, lng: number) {
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const angle = ((h % 360) * Math.PI) / 180;
  const dist = 0.0006 + ((h >> 9) % 80) / 100000; // ~65–150 m
  return { lat: lat + Math.sin(angle) * dist, lng: lng + Math.cos(angle) * dist };
}

export function toDTO(l: ListingDoc, opts: { privileged?: boolean } = {}): ListingDTO {
  const id = String(l._id);
  const [lng, lat] = (l.location?.coordinates ?? [90.4026, 23.7808]) as number[];
  const area = getArea(l.area);
  const pos = opts.privileged ? { lat, lng } : approximate(id, lat, lng);
  return {
    id,
    status: l.status as ListingStatus,
    title: l.title,
    description: l.description,
    type: l.type as UnitType,
    area: l.area,
    areaName: area?.name ?? l.area,
    areaNameBn: area?.nameBn ?? "",
    buildingName: l.buildingName,
    landmark: l.landmark ?? "",
    road: l.road,
    block: l.block,
    ...(opts.privileged ? { houseNo: l.houseNo } : {}),
    lat: pos.lat,
    lng: pos.lng,
    exactLocation: !!opts.privileged,
    bedrooms: l.bedrooms,
    bathrooms: l.bathrooms,
    balconies: l.balconies,
    sizeSqft: l.sizeSqft ?? null,
    floor: l.floor ?? null,
    totalFloors: l.totalFloors ?? null,
    furnishing: l.furnishing as ListingDTO["furnishing"],
    rent: l.rent,
    advanceMonths: l.advanceMonths,
    serviceCharge: l.serviceCharge,
    utilityEstimate: l.utilityEstimate,
    gas: l.gas as ListingDTO["gas"],
    electricity: l.electricity as ListingDTO["electricity"],
    negotiable: l.negotiable,
    totalMonthlyCost: l.totalMonthlyCost,
    availableFrom: new Date(l.availableFrom).toISOString(),
    minStayMonths: l.minStayMonths,
    eligibility: l.eligibility as Eligibility[],
    petsAllowed: l.petsAllowed,
    facilities: l.facilities as Facility[],
    images: l.images.map((i) => i.url),
    allowCall: l.contact?.allowCall ?? true,
    callFrom: l.contact?.callFrom ?? "09:00",
    callTo: l.contact?.callTo ?? "21:00",
    isAgent: !!l.agent,
    agentFee: l.agent ? plainFee(l.agentFee) : null,
    stats: { views: l.stats?.views ?? 0, saves: l.stats?.saves ?? 0, leads: l.stats?.leads ?? 0 },
    qualityScore: l.qualityScore,
    ...(opts.privileged ? { flags: l.moderation?.flags ?? [], moderationNote: l.moderation?.note ?? "", held: !!l.moderation?.hold, hold: l.moderation?.hold ?? null } : {}),
    publishedAt: l.publishedAt ? new Date(l.publishedAt).toISOString() : null,
    expiresAt: l.expiresAt ? new Date(l.expiresAt).toISOString() : null,
    createdAt: new Date(l.createdAt).toISOString(),
  };
}

export function buildQuery(f: SearchFilters): MongoQuery {
  const q: MongoQuery = { status: "live" };
  if (f.q) {
    const areaHit = searchAreas(f.q, 1)[0];
    if (areaHit && !f.area) q.area = areaHit.slug;
    else q.$text = { $search: f.q };
  }
  if (f.area) q.area = f.area;
  if (f.type) q.type = f.type;
  if (f.minRent !== undefined || f.maxRent !== undefined) {
    q.rent = {};
    if (f.minRent !== undefined) q.rent.$gte = f.minRent;
    if (f.maxRent !== undefined) q.rent.$lte = f.maxRent;
  }
  if (f.beds) q.bedrooms = { $gte: f.beds };
  if (f.baths) q.bathrooms = { $gte: f.baths };
  if (f.for) q.$or = [{ eligibility: f.for }, { eligibility: { $size: 0 } }];
  if (f.facilities.length) q.facilities = { $all: f.facilities };
  if (f.furnished) q.furnishing = { $in: ["semi", "furnished"] };
  if (f.ownerOnly) q.agent = null;
  if (f.pets) q.petsAllowed = true;
  if (f.availableBy) {
    const [y, m] = f.availableBy.split("-").map(Number);
    q.availableFrom = { $lt: new Date(Date.UTC(y, m, 1)) };
  }
  if (f.near) {
    q.location = { $geoWithin: { $centerSphere: [[f.near.lng, f.near.lat], f.near.km / 6378.1] } };
  }
  return q;
}

export function sortSpec(sort: SortKey): Record<string, 1 | -1> {
  switch (sort) {
    case "newest":
      return { publishedAt: -1 };
    case "price_asc":
      return { totalMonthlyCost: 1 };
    case "price_desc":
      return { totalMonthlyCost: -1 };
    default:
      return { qualityScore: -1, publishedAt: -1 };
  }
}

/** Moves live listings past their expiry date to "expired". Cheap enough to run on reads in the MVP. */
export async function expireStale() {
  await Listing.updateMany({ status: "live", expiresAt: { $lt: new Date() } }, { $set: { status: "expired" } });
}

/* ------------------------------------------------------------------ */
/* Personalization                                                     */
/* ------------------------------------------------------------------ */

export type Preferences = NonNullable<UserDoc["preferences"]>;
export type Match = { score: number; reasons: string[] };

export function hasPreferences(p?: UserDoc["preferences"] | null): p is Preferences {
  return !!p && !!(p.completed || p.budgetMax || p.areas?.length || p.workArea || p.householdType);
}

export function computeMatch(l: ListingDTO, p: Preferences): Match {
  const reasons: string[] = [];
  const cost = l.totalMonthlyCost;

  // Budget (30)
  let budget = 0.5;
  if (p.budgetMax) {
    const over = cost / p.budgetMax;
    budget = over <= 1 ? 1 : over <= 1.1 ? 0.6 : over <= 1.25 ? 0.3 : 0;
    if (p.budgetMin && cost < p.budgetMin * 0.6) budget = Math.min(budget, 0.7);
    if (over <= 1) reasons.push("Within budget");
  }

  // Location (25)
  let loc = 0.5;
  const work = getArea(p.workArea);
  if (p.areas?.includes(l.area)) {
    loc = 1;
    reasons.push(`In ${l.areaName}`);
  } else if (p.areas?.length) {
    const nearest = Math.min(
      ...p.areas.map((s) => {
        const a = getArea(s);
        return a ? distanceKm(a, l) : 99;
      }),
    );
    loc = nearest <= 2 ? 0.75 : nearest <= 5 ? 0.45 : 0.1;
  }
  if (work) {
    const km = distanceKm(work, l);
    const w = km <= 3 ? 1 : km <= 6 ? 0.75 : km <= 10 ? 0.45 : 0.15;
    loc = p.areas?.length ? Math.max(loc, w) : w;
    if (km <= 8) reasons.push(`~${commuteMinutes(km)} min to ${work.name}`);
  }

  // Household eligibility (15)
  let elig = 0.6;
  if (p.householdType) {
    elig = l.eligibility.length === 0 ? 0.8 : l.eligibility.includes(p.householdType as Eligibility) ? 1 : 0;
    if (elig === 1) reasons.push(`Allows ${ELIGIBILITY[p.householdType as Eligibility].toLowerCase()}`);
  }

  // Must-have facilities (10)
  let fac = 1;
  if (p.mustHaves?.length) {
    const have = p.mustHaves.filter((m) => l.facilities.includes(m as Facility));
    fac = have.length / p.mustHaves.length;
    if (have.length) reasons.push(`Has ${have.slice(0, 2).map((h) => FACILITIES[h as Facility].toLowerCase()).join(", ")}`);
  }

  // Unit fit (10)
  let unit = 0.6;
  const typeOk = !p.unitTypes?.length || p.unitTypes.includes(l.type);
  const bedsOk = !p.bedrooms || l.bedrooms >= p.bedrooms;
  unit = typeOk && bedsOk ? 1 : typeOk || bedsOk ? 0.5 : 0.1;

  // Freshness (5) + quality (5)
  const age = l.publishedAt ? (Date.now() - new Date(l.publishedAt).getTime()) / 86_400_000 : 30;
  const fresh = age <= 3 ? 1 : age <= 14 ? 0.7 : 0.4;
  if (age <= 3) reasons.push("Just listed");
  const quality = l.qualityScore / 100;

  const score = 30 * budget + 25 * loc + 15 * elig + 10 * fac + 10 * unit + 5 * fresh + 5 * quality;
  return { score: Math.round(Math.min(99, score)), reasons: reasons.slice(0, 3) };
}

/** Hard constraints for the personalized feed, before scoring. */
export function feedQuery(p: Preferences): MongoQuery {
  const q: MongoQuery = { status: "live" };
  if (p.budgetMax) q.totalMonthlyCost = { $lte: Math.round(p.budgetMax * 1.25) };
  if (p.householdType) q.$or = [{ eligibility: p.householdType }, { eligibility: { $size: 0 } }];
  if (p.unitTypes?.length) q.type = { $in: p.unitTypes };
  return q;
}

/* ------------------------------------------------------------------ */
/* Publishing pipeline                                                 */
/* ------------------------------------------------------------------ */

export function computeQuality(l: Pick<ListingDoc, "images" | "description" | "facilities" | "sizeSqft" | "road" | "buildingName">) {
  let s = 0;
  s += Math.min(5, l.images.length) * 8;
  s += Math.min(20, Math.floor((l.description?.length ?? 0) / 15));
  s += Math.min(15, l.facilities.length * 2);
  if (l.sizeSqft) s += 10;
  if (l.road) s += 8;
  if (l.buildingName) s += 7;
  return Math.min(100, s);
}

/** Automated checks (SRS FR-TRUST-01). Any flag sends the listing to manual review. */
export async function moderationFlags(l: ListingDoc): Promise<string[]> {
  const flags: string[] = [];
  if (l.images.length < 3) flags.push("few_photos");
  const text = `${l.title}\n${l.description}`;
  if (SCAM_PATTERNS.some((r) => r.test(text))) flags.push("scam_words");

  const peers = await Listing.find({ status: "live", area: l.area, type: l.type, _id: { $ne: l._id } })
    .select("totalMonthlyCost")
    .limit(200)
    .lean();
  if (peers.length >= 5) {
    const sorted = peers.map((p) => p.totalMonthlyCost).sort((a, b) => a - b);
    const median = sorted[Math.floor(sorted.length / 2)];
    if (l.totalMonthlyCost < median * 0.35 || l.totalMonthlyCost > median * 3) flags.push("price_outlier");
  }

  if (l.agent) {
    const area = getArea(l.area);
    const [lng, lat] = (l.location?.coordinates ?? []) as number[];
    if (area && lat && distanceKm(area, { lat, lng }) > AGENT_PIN_KM) flags.push("pin_far");
    if (l.road && l.houseNo) {
      const same = await Listing.exists({ _id: { $ne: l._id }, area: l.area, road: l.road, houseNo: l.houseNo, floor: l.floor, status: { $in: ["live", "pending", "awaiting_owner"] } });
      if (same) flags.push("possible_duplicate");
    }
  }

  const hashes = l.images.map((i) => i.hash).filter(Boolean);
  if (hashes.length) {
    const dup = await Listing.exists({ owner: { $ne: l.owner }, "images.hash": { $in: hashes } });
    if (dup) flags.push("duplicate_photos");
  }
  return flags;
}

export const FLAG_LABELS: Record<string, string> = {
  few_photos: "Fewer than 3 photos",
  scam_words: "Possible advance-fee scam wording",
  price_outlier: "Price far from area median",
  duplicate_photos: "Photos used by another owner's listing",
  reported_rented: "Reported as already rented",
  resubmitted: "Edited after a moderator rejected or took it down",
  pin_far: "Agent listing: map pin is far from the chosen area",
  possible_duplicate: "Another listing has the same area, road, house and floor",
};

export function goLive(l: { status?: string; publishedAt?: Date | null; expiresAt?: Date | null; confirmedAt?: Date | null }) {
  const now = new Date();
  l.status = "live";
  l.publishedAt = l.publishedAt ?? now;
  l.confirmedAt = now;
  l.expiresAt = new Date(now.getTime() + LISTING_LIFETIME_DAYS * 86_400_000);
}

/** Notifies users whose saved searches match a listing that just went live. */
export async function notifySavedSearches(listingId: Types.ObjectId, ownerId: Types.ObjectId) {
  const searches = await SavedSearch.find({ user: { $ne: ownerId } }).limit(5000).lean();
  const listing = await Listing.findById(listingId).select("title area rent").lean();
  if (!listing) return;
  for (const s of searches) {
    const f = parseFilters(new URLSearchParams(s.query));
    const match = await Listing.exists({ ...buildQuery(f), _id: listingId });
    if (match) {
      await Notification.create({
        user: s.user,
        audience: "tenant",
        kind: "saved_search",
        title: `New match for “${s.label}”`,
        body: `${listing.title} · ৳${listing.rent.toLocaleString("en-IN")}/month`,
        link: `/listings/${listingId}`,
      });
    }
  }
}

export const AREA_OPTIONS = AREAS.map((a) => ({ value: a.slug, label: a.name, bn: a.nameBn }));
