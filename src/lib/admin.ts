import "server-only";
import type { Types } from "mongoose";
import { cache } from "react";
import { authedAs, fail } from "./api";
import { ADMIN_SLA_HOURS, type AdminActionKey, type AdminTarget } from "./constants";
import { AdminAction, AgentApplication, Listing, Message, Notification, Report, Settlement, User, Viewing, type UserDoc } from "./models";
import { managerMode, managerOf, sameId } from "./roles-on-record";

type Id = Types.ObjectId | string;

/** For admin API routes: the signed-in admin, or 401/403. */
export const authedAdmin = () => authedAs("admin");

/** Records an admin decision in the append-only audit log. */
export async function logAdmin(
  admin: Pick<UserDoc, "_id">,
  action: AdminActionKey,
  target: { type: AdminTarget; id: Id; subject?: Id | null; label?: string },
  note = "",
) {
  await AdminAction.create({ admin: admin._id, action, targetType: target.type, target: target.id, subject: target.subject ?? null, label: target.label ?? "", note });
}

/* ------------------------------------------------------------------ */
/* Queues                                                               */
/* ------------------------------------------------------------------ */

/** Unreviewed messages caught by the scam-wording check. */
export const FLAGGED_OPEN = { flagged: true, "flagReview.at": null };

export type QueueStat = { count: number; oldest: Date | null; overdue: number; slaHours: number };

const hoursAgo = (h: number) => new Date(Date.now() - h * 3_600_000);

async function queueStat(model: typeof Listing | typeof User | typeof Message | typeof AgentApplication | typeof Settlement, filter: Record<string, unknown>, dateField: string, slaHours: number): Promise<QueueStat> {
  const m = model as unknown as typeof Listing;
  const [count, overdue, first] = await Promise.all([
    m.countDocuments(filter),
    m.countDocuments({ ...filter, [dateField]: { $lt: hoursAgo(slaHours) } }),
    m.findOne(filter).sort({ [dateField]: 1 }).select(dateField).lean(),
  ]);
  const oldest = first ? (dateField.split(".").reduce<unknown>((o, k) => (o as Record<string, unknown> | null)?.[k], first) as Date | null) : null;
  return { count, oldest: oldest ?? null, overdue, slaHours };
}

/**
 * Sizes and ages of the four moderation queues, for the console navigation and overview.
 * Reports are counted per listing, since all open reports on a listing are decided together.
 */
export const adminQueues = cache(async () => {
  const [review, identity, messages, reportGroups, agents, disputes] = await Promise.all([
    queueStat(Listing, { status: "pending" }, "createdAt", ADMIN_SLA_HOURS.review),
    queueStat(User, { "identity.status": "pending" }, "identity.submittedAt", ADMIN_SLA_HOURS.identity),
    queueStat(Message, FLAGGED_OPEN, "createdAt", ADMIN_SLA_HOURS.messages),
    Report.aggregate<{ _id: Types.ObjectId; oldest: Date; scam: number }>([
      { $match: { status: "open" } },
      { $group: { _id: "$listing", oldest: { $min: "$createdAt" }, scam: { $max: { $cond: [{ $eq: ["$reason", "scam"] }, 1, 0] } } } },
    ]),
    queueStat(AgentApplication, { status: "pending" }, "submittedAt", ADMIN_SLA_HOURS.agents),
    queueStat(Settlement, { status: "disputed" }, "dispute.at", ADMIN_SLA_HOURS.disputes),
  ]);
  const reports: QueueStat & { scam: number } = {
    count: reportGroups.length,
    oldest: reportGroups.reduce<Date | null>((min, g) => (!min || g.oldest < min ? g.oldest : min), null),
    overdue: reportGroups.filter((g) => g.oldest < hoursAgo(g.scam ? ADMIN_SLA_HOURS.scamReports : ADMIN_SLA_HOURS.reports)).length,
    slaHours: ADMIN_SLA_HOURS.reports,
    scam: reportGroups.filter((g) => g.scam).length,
  };
  return { review, reports, identity, messages, agents, disputes };
});
export type AdminQueues = Awaited<ReturnType<typeof adminQueues>>;

/* ------------------------------------------------------------------ */
/* Account suspension                                                   */
/* ------------------------------------------------------------------ */

/**
 * Suspends a member account: they are signed out at once (getCurrentUser refuses suspended users),
 * their listings leave search, and upcoming viewings are cancelled so nobody travels to meet them.
 */
export async function suspendUser(admin: UserDoc, userId: Id, reason: string, via: AdminActionKey = "user.suspend") {
  const user = await User.findById(userId);
  if (!user) fail(404, "User not found.");
  const u = user!;
  if (String(u._id) === String(admin._id)) fail(400, "You cannot suspend your own account.");
  if (u.roles.includes("admin")) fail(400, "Admin accounts cannot be suspended from the console. Remove the admin role first.");
  if (u.status === "suspended") fail(409, "This account is already suspended.");

  u.status = "suspended";
  u.set("suspension", { reason, at: new Date(), by: admin._id });
  await u.save();

  // Listings they own, and listings they manage as an agent.
  const paused = await Listing.updateMany(
    { $or: [{ owner: u._id }, { agent: u._id }], status: { $in: ["live", "pending"] } },
    { $set: { status: "paused", "moderation.hold": "suspension", "moderation.note": "Paused while an account on this listing is suspended" } },
  );

  const upcoming = await Viewing.find({ $or: [{ tenant: u._id }, { landlord: u._id }, { agent: u._id }], status: { $in: ["requested", "confirmed"] }, endsAt: { $gt: new Date() } }).lean();
  for (const v of upcoming) {
    // Recorded as cancelled by the suspended person's side; the other side is told why.
    const otherIsTenant = !sameId(v.tenant, u._id);
    await Viewing.updateOne({ _id: v._id }, { $set: { status: "cancelled", cancelledBy: otherIsTenant ? "landlord" : "tenant" } });
    await Notification.create({
      user: otherIsTenant ? v.tenant : managerOf(v),
      audience: otherIsTenant ? "tenant" : managerMode(v),
      kind: "viewing",
      title: "A viewing was cancelled",
      body: "ToLet Dhaka cancelled this viewing because the other person's account is under review. Please do not send them money or meet them.",
      link: "/viewings",
    });
  }

  await logAdmin(admin, via, { type: "user", id: u._id, subject: u._id, label: u.name || u.phone }, reason);
  return { pausedListings: paused.modifiedCount, cancelledViewings: upcoming.length };
}

/** Restores a suspended account. Listings paused by the suspension stay paused; the owner can resume them. */
export async function reinstateUser(admin: UserDoc, userId: Id, note: string) {
  const user = await User.findById(userId);
  if (!user) fail(404, "User not found.");
  const u = user!;
  if (u.status !== "suspended") fail(409, "This account is not suspended.");
  u.status = "active";
  u.set("suspension", { reason: "", at: null, by: null });
  await u.save();
  await Listing.updateMany({ $or: [{ owner: u._id }, { agent: u._id }], "moderation.hold": "suspension" }, { $set: { "moderation.hold": null, "moderation.note": "" } });
  await Notification.create({
    user: u._id,
    kind: "account",
    title: "Your account is active again",
    body: "Thanks for your patience. Any listings that were paused stay paused until you resume them from your dashboard.",
    link: "/account",
  });
  await logAdmin(admin, "user.reinstate", { type: "user", id: u._id, subject: u._id, label: u.name || u.phone }, note);
}

/* ------------------------------------------------------------------ */
/* Lists                                                                */
/* ------------------------------------------------------------------ */

export const PAGE_SIZE = 20;

export type AdminSearchParams = Promise<Record<string, string | string[] | undefined>>;

export function param(sp: Record<string, string | string[] | undefined>, key: string) {
  const v = sp[key];
  return (Array.isArray(v) ? v[0] : v)?.trim() ?? "";
}

export function pageOf(sp: Record<string, string | string[] | undefined>) {
  const n = Number.parseInt(param(sp, "page"), 10);
  const page = Number.isFinite(n) && n > 0 ? Math.min(n, 500) : 1;
  return { page, skip: (page - 1) * PAGE_SIZE, limit: PAGE_SIZE };
}

/** For user-typed search text inside a MongoDB regex. */
export function escapeRegex(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
