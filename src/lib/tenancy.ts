import "server-only";
import { Types } from "mongoose";
import { tenancyEnd } from "./agreements";
import { agreementEvent } from "./conversations";
import { Agreement, Conversation, Counter, Listing, Message, Notification, Tenancy, Viewing, type AgreementDoc } from "./models";
import { managerOf } from "./roles-on-record";
import { createSettlement } from "./settlements";

type Id = Types.ObjectId | string;

/* ---------------- Dates (Dhaka calendar days as YYYY-MM-DD) ---------------- */

/** Today's date in Dhaka (UTC+6, no daylight saving). */
export function todayYmd(now = new Date()) {
  return new Date(now.getTime() + 6 * 3_600_000).toISOString().slice(0, 10);
}

export function addMonthsYmd(ymd: string, months: number) {
  const [y, m, d] = ymd.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1 + months, 1));
  const last = new Date(Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth() + 1, 0)).getUTCDate();
  dt.setUTCDate(Math.min(d, last));
  return dt.toISOString().slice(0, 10);
}

export function daysBetween(fromYmd: string, toYmd: string) {
  return Math.round((Date.parse(`${toYmd}T00:00:00Z`) - Date.parse(`${fromYmd}T00:00:00Z`)) / 86_400_000);
}

/** The next date rent is due, on or after today. */
export function nextRentDue(t: { startDate: string; rentDueDay: number }, today = todayYmd()) {
  const from = t.startDate > today ? t.startDate : today;
  const [y, m, d] = from.split("-").map(Number);
  const day = Math.min(t.rentDueDay, 28);
  const candidate = `${y}-${String(m).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  return d <= day ? candidate : addMonthsYmd(candidate, 1);
}

/* ---------------- Listing becomes rented ---------------- */

/**
 * Takes a listing off the market. Everyone else who enquired is told, their open viewings are cancelled,
 * and any other agreement in progress for the listing is cancelled. `keepTenant` is the person renting it.
 */
export async function markListingRented(listingId: Id, opts: { keepTenant?: Id | null; byOwner?: boolean } = {}) {
  const listing = await Listing.findById(listingId);
  if (!listing) return;
  listing.status = "rented";
  listing.rentedAt = new Date();
  await listing.save();

  const keep = opts.keepTenant ? String(opts.keepTenant) : null;

  const convos = await Conversation.find({ listing: listing._id });
  for (const c of convos) {
    if (keep && String(c.tenant) === keep) {
      if (c.status !== "selected") await Conversation.updateOne({ _id: c._id }, { $set: { status: "selected" } });
      continue;
    }
    const body = "This home has now been rented. Thank you for your interest.";
    await Message.create({ conversation: c._id, sender: managerOf(c), body, kind: "system" });
    c.lastMessage = body;
    c.lastMessageAt = new Date();
    c.unreadTenant += 1;
    if (c.status !== "rejected") c.status = "rejected";
    await c.save();
    await Notification.create({
      user: c.tenant,
      audience: "tenant",
      kind: "listing_rented",
      title: "A home you asked about has been rented",
      body: listing.title,
      link: `/search?area=${listing.area}&type=${listing.type}`,
    });
  }

  const openViewings = await Viewing.find({
    listing: listing._id,
    status: { $in: ["requested", "confirmed"] },
    ...(keep ? { tenant: { $ne: keep } } : {}),
  });
  for (const v of openViewings) {
    v.status = "cancelled";
    v.cancelledBy = "landlord";
    v.reply = "The home has been rented.";
    await v.save();
  }

  const otherAgreements = await Agreement.find({
    listing: listing._id,
    status: { $in: ["draft", "sent", "changes_requested", "signing"] },
    ...(keep ? { tenant: { $ne: keep } } : {}),
  });
  for (const a of otherAgreements) {
    a.status = "cancelled";
    a.events.push({ at: new Date(), by: null, action: "cancelled", note: "The home was rented to someone else." });
    await a.save();
    await agreementEvent(a, null, `Agreement ${a.number} was cancelled because the home has been rented.`, "An agreement was cancelled");
  }
}

/** Called once both parties have signed: records the tenancy and takes the home off the market. */
export async function startTenancy(a: Pick<AgreementDoc, "_id" | "listing" | "landlord" | "tenant" | "agent" | "terms" | "number">) {
  const t = a.terms!;
  // The agent's charge becomes due with the second signature (one per agreement, however often this runs).
  await createSettlement(a);
  const existing = await Tenancy.findOne({ agreement: a._id });
  if (existing) return existing;
  const tenancy = await Tenancy.create({
    agreement: a._id,
    listing: a.listing,
    landlord: a.landlord,
    tenant: a.tenant!,
    agent: a.agent ?? null,
    startDate: t.startDate,
    endDate: tenancyEnd({ startDate: t.startDate, termMonths: t.termMonths }),
    monthlyRent: t.monthlyRent,
    serviceCharge: t.serviceCharge,
    rentDueDay: t.rentDueDay,
    noticeMonths: t.noticeMonths,
    events: [{ at: new Date(), by: null, action: "started", note: `Agreement ${a.number}` }],
  });
  await markListingRented(a.listing, { keepTenant: a.tenant });
  return tenancy;
}

/** Blocks a second tenancy that would overlap one that is still running. */
export async function assertListingFree(listingId: Id, startDate: string) {
  const current = await Tenancy.findOne({ listing: listingId, status: { $in: ["active", "notice"] } }).lean();
  if (!current) return null;
  if (current.status === "active") return "This home has an active tenancy. The current tenancy must be given notice or ended first.";
  if (current.notice?.moveOutDate && startDate < current.notice.moveOutDate) {
    return `The current tenant moves out on ${current.notice.moveOutDate}. Set the start date on or after that day.`;
  }
  return null;
}

/* ---------------- Viewing queue ---------------- */

/**
 * How many people are lined up to see a home, and where this tenant is in that line.
 * Order is by when each person first asked for a viewing that is still open.
 */
export async function viewingQueue(listingId: Id, tenantId?: Id | null) {
  const open = await Viewing.find({ listing: listingId, status: { $in: ["requested", "confirmed"] }, endsAt: { $gt: new Date() } })
    .sort({ createdAt: 1 })
    .select("tenant createdAt")
    .lean();
  const order: string[] = [];
  for (const v of open) if (!order.includes(String(v.tenant))) order.push(String(v.tenant));
  const idx = tenantId ? order.indexOf(String(tenantId)) : -1;
  return { total: order.length, position: idx >= 0 ? idx + 1 : null };
}

export async function viewingQueues(listingIds: Id[]) {
  const rows = await Viewing.aggregate<{ _id: Types.ObjectId; tenants: Types.ObjectId[] }>([
    { $match: { listing: { $in: listingIds.map((i) => new Types.ObjectId(String(i))) }, status: { $in: ["requested", "confirmed"] }, endsAt: { $gt: new Date() } } },
    { $sort: { createdAt: 1 } },
    { $group: { _id: "$listing", tenants: { $push: "$tenant" } } },
  ]);
  const out = new Map<string, string[]>();
  for (const r of rows) {
    const order: string[] = [];
    for (const t of r.tenants) if (!order.includes(String(t))) order.push(String(t));
    out.set(String(r._id), order);
  }
  return out;
}

export function ordinal(n: number) {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] || s[v] || s[0]}`;
}

/* ---------------- Access and receipts ---------------- */

/** The tenancy and the viewer's side of it, or null if the viewer is neither party. */
export async function tenancyFor(id: Id, userId: Id) {
  const t = await Tenancy.findById(id);
  if (!t) return null;
  const role: "landlord" | "tenant" | null =
    String(t.landlord) === String(userId) ? "landlord" : String(t.tenant) === String(userId) ? "tenant" : null;
  return role ? { tenancy: t, role } : null;
}

/**
 * Next number in the owner's receipt book for the year, gap-free: 2026/0001, 2026/0002…
 * The stored payment is the owner's counterfoil (Premises Rent Control Act 1991, s.13(2)).
 */
export async function nextReceiptNo(landlord: Id, paidOn: string) {
  const year = paidOn.slice(0, 4);
  const c = await Counter.findOneAndUpdate({ key: `receipt:${landlord}:${year}` }, { $inc: { seq: 1 } }, { upsert: true, returnDocument: "after" }).lean();
  return `${year}/${String(c?.seq ?? 1).padStart(4, "0")}`;
}
