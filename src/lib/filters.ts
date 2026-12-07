import { getArea } from "./areas";
import {
  ELIGIBILITY,
  ELIGIBILITY_KEYS,
  FACILITY_KEYS,
  UNIT_TYPE_KEYS,
  type Eligibility,
  type Facility,
  type UnitType,
} from "./constants";

/* Pure helpers shared by the server and client components. */
/* ------------------------------------------------------------------ */
/* Search filters <-> URL                                              */
/* ------------------------------------------------------------------ */

export const MIN_RADIUS_KM = 0.3;
export const MAX_RADIUS_KM = 15;

export type SortKey = "recommended" | "newest" | "price_asc" | "price_desc" | "nearest";

export type SearchFilters = {
  q?: string;
  area?: string;
  type?: UnitType;
  minRent?: number;
  maxRent?: number;
  beds?: number;
  baths?: number;
  for?: Eligibility;
  facilities: Facility[];
  furnished?: boolean;
  ownerOnly?: boolean;
  pets?: boolean;
  availableBy?: string; // YYYY-MM
  near?: { lat: number; lng: number; km: number };
  sort: SortKey;
  page: number;
};

type RawParams = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || undefined;
const num = (v: string | undefined) => {
  const n = v === undefined ? NaN : Number(v);
  return Number.isFinite(n) && n >= 0 ? n : undefined;
};

export function parseFilters(sp: RawParams | URLSearchParams): SearchFilters {
  const get = (k: string) => (sp instanceof URLSearchParams ? sp.get(k) ?? undefined : one(sp[k]));
  const type = get("type");
  const elig = get("for");
  const sort = get("sort") as SortKey | undefined;
  const lat = num(get("lat"));
  const lng = num(get("lng"));
  return {
    q: get("q")?.slice(0, 80),
    area: getArea(get("area")) ? get("area") : undefined,
    type: UNIT_TYPE_KEYS.includes(type as UnitType) ? (type as UnitType) : undefined,
    minRent: num(get("minRent")),
    maxRent: num(get("maxRent")),
    beds: num(get("beds")),
    baths: num(get("baths")),
    for: ELIGIBILITY_KEYS.includes(elig as Eligibility) ? (elig as Eligibility) : undefined,
    facilities: (get("facilities") ?? "")
      .split(",")
      .filter((f): f is Facility => FACILITY_KEYS.includes(f as Facility)),
    furnished: get("furnished") === "1" || undefined,
    ownerOnly: get("ownerOnly") === "1" || undefined,
    pets: get("pets") === "1" || undefined,
    availableBy: /^\d{4}-\d{2}$/.test(get("availableBy") ?? "") ? get("availableBy") : undefined,
    near: lat !== undefined && lng !== undefined ? { lat, lng, km: Math.min(Math.max(num(get("km")) ?? 3, MIN_RADIUS_KM), MAX_RADIUS_KM) } : undefined,
    sort: sort && ["recommended", "newest", "price_asc", "price_desc", "nearest"].includes(sort) ? sort : "recommended",
    page: Math.max(1, Math.floor(num(get("page")) ?? 1)),
  };
}

export function filtersToQuery(f: Partial<SearchFilters>): string {
  const p = new URLSearchParams();
  const set = (k: string, v: unknown) => {
    if (v !== undefined && v !== null && v !== "" && v !== false) p.set(k, v === true ? "1" : String(v));
  };
  set("q", f.q);
  set("area", f.area);
  set("type", f.type);
  set("minRent", f.minRent);
  set("maxRent", f.maxRent);
  set("beds", f.beds);
  set("baths", f.baths);
  set("for", f.for);
  if (f.facilities?.length) p.set("facilities", f.facilities.join(","));
  set("furnished", f.furnished);
  set("ownerOnly", f.ownerOnly);
  set("pets", f.pets);
  set("availableBy", f.availableBy);
  if (f.near) {
    p.set("lat", f.near.lat.toFixed(5));
    p.set("lng", f.near.lng.toFixed(5));
    p.set("km", String(Math.round(f.near.km * 10) / 10));
  }
  if (f.sort && f.sort !== "recommended") p.set("sort", f.sort);
  if (f.page && f.page > 1) p.set("page", String(f.page));
  return p.toString();
}

export function describeFilters(f: SearchFilters) {
  const parts: string[] = [];
  if (f.type) parts.push(UNIT_TYPE_LABEL(f.type));
  else parts.push("Homes");
  if (f.area) parts.push(`in ${getArea(f.area)?.name}`);
  else if (f.near) parts.push(`within ${f.near.km} km`);
  else parts.push("in Dhaka");
  if (f.maxRent) parts.push(`under ৳${f.maxRent.toLocaleString("en-IN")}`);
  if (f.beds) parts.push(`${f.beds}+ beds`);
  if (f.for) parts.push(`for ${ELIGIBILITY[f.for].toLowerCase()}`);
  return parts.join(" ");
}
const UNIT_TYPE_LABEL = (t: UnitType) =>
  ({
    family_flat: "Family flats",
    bachelor_flat: "Bachelor flats",
    sublet: "Sublets",
    seat: "Seats",
    hostel: "Hostels",
    office: "Offices",
    shop: "Shops",
  })[t];

