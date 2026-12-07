/** Agent accounts: approval, owner mandates, and what happens when either ends. */
import "server-only";
import type { Types } from "mongoose";
import { fail } from "./api";
import { getArea } from "./areas";
import { MANDATE_SMS_PER_AGENT, MANDATE_SMS_PER_OWNER } from "./constants";
import { agreementEvent, postEvent } from "./conversations";
import { DEFAULT_MAX_FEE_PERCENT, feeProblem, type AgentFee } from "./fees";
import { formatDateTime, normalizePhone } from "./format";
import { goLive, moderationFlags, notifySavedSearches } from "./listings";
import { AgentProfile, Agreement, Conversation, Listing, Mandate, Notification, User, Viewing, type AgentProfileDoc, type ListingDoc, type UserDoc } from "./models";
import { managerMode, managerOf, sameId } from "./roles-on-record";
import { sendSms } from "./sms";

type Id = Types.ObjectId | string;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type ListingRecord = any; // a hydrated Listing document

export const maxFeePercent = () => {
  const n = Number(process.env.AGENT_FEE_MAX_PERCENT);
  return Number.isFinite(n) && n > 0 ? n : DEFAULT_MAX_FEE_PERCENT;
};

export function assertFee(fee: AgentFee, rent: number) {
  const problem = feeProblem(fee, rent, maxFeePercent());
  if (problem) fail(400, problem);
}

/** The approved profile behind an agent account. */
export async function requireAgentProfile(userId: Id) {
  const p = await AgentProfile.findOne({ user: userId }).lean<AgentProfileDoc>();
  if (!p || p.status !== "active") fail(403, "Your agent account is not active.");
  return p!;
}

export function assertArea(profile: Pick<AgentProfileDoc, "areas">, area: string) {
  if (!profile.areas.includes(area)) {
    fail(403, `You are not approved to list in ${getArea(area)?.name ?? area}. Your areas: ${profile.areas.map((a) => getArea(a)?.name ?? a).join(", ") || "none"}.`);
  }
}

/** Public names of agents, by user id. */
export async function agentProfiles(ids: unknown[]) {
  const unique = [...new Set(ids.filter(Boolean).map(String))];
  if (!unique.length) return new Map<string, AgentProfileDoc>();
  const rows = await AgentProfile.find({ user: { $in: unique } }).lean<AgentProfileDoc[]>();
  return new Map(rows.map((p) => [String(p.user), p]));
}

/* ------------------------------------------------------------------ */
/* Owner mandates                                                      */
/* ------------------------------------------------------------------ */

/** The owner's account for a number the agent entered, created if the number is new to ToLet Dhaka. */
export async function findOrCreateOwner(agent: Pick<UserDoc, "_id" | "phone">, rawPhone: string, name: string) {
  const phone = normalizePhone(rawPhone);
  if (!phone) fail(400, "Enter the owner’s Bangladeshi mobile number, e.g. 01712-345678.");
  if (phone === agent.phone) fail(400, "That is your own number. List your own home from your owner account, without a charge.");
  let owner = await User.findOne({ phone });
  if (!owner) owner = await User.create({ phone, name, roles: ["tenant"] });
  else if (!owner.name) await User.updateOne({ _id: owner._id }, { $set: { name } });
  if (owner.roles.includes("admin") || owner.status === "suspended") fail(409, "This number cannot be used. Check it with the owner.");
  if (owner.agentRequestsBlocked) fail(409, "This owner has asked not to receive requests from agents.");
  return owner;
}

/** Stops confirmation messages being used to pester people. */
export async function assertSmsAllowed(agentId: Id, ownerId: Id) {
  const since = new Date(Date.now() - 86_400_000);
  const count = async (filter: Record<string, unknown>) => {
    const rows = await Mandate.find({ ...filter, requestedAt: { $gt: since } }).select("requestedAt").lean();
    return rows.reduce((n, m) => n + m.requestedAt.filter((d: Date) => d > since).length, 0);
  };
  if ((await count({ owner: ownerId })) >= MANDATE_SMS_PER_OWNER) fail(429, "This owner has already received today’s limit of confirmation requests. Try again tomorrow.");
  if ((await count({ agent: agentId })) >= MANDATE_SMS_PER_AGENT) fail(429, "You have reached today’s limit of confirmation requests.");
}

export async function askOwner(mandateId: Id) {
  const m = await Mandate.findById(mandateId);
  if (!m) return;
  const [owner, listing, profile] = await Promise.all([
    User.findById(m.owner).select("phone").lean(),
    Listing.findById(m.listing).select("title").lean(),
    AgentProfile.findOne({ user: m.agent }).select("displayName").lean(),
  ]);
  if (!owner || !listing || !profile) return;
  m.requestedAt.push(new Date());
  await m.save();
  const link = `/mandates/${m._id}`;
  await Notification.create({ user: m.owner, audience: "landlord", kind: "mandate", title: `${profile.displayName} asks to manage your home`, body: listing.title, link });
  const site = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";
  try {
    await sendSms(owner.phone, `${profile.displayName} wants to list your home on ToLet Dhaka. Nothing goes live unless you agree. Check and answer: ${site}${link}`);
  } catch (err) {
    // The request stays open and can be sent again.
    console.error("[mandate] SMS failed", err);
  }
}

/** Runs the automatic checks and puts the listing live or into review. */
export async function publish(listing: ListingRecord) {
  const flags = await moderationFlags(listing as unknown as ListingDoc);
  // A moderator's hold survives: the listing still has to pass review.
  const hold = listing.moderation?.hold === "admin" ? "admin" : null;
  if (hold) flags.push("resubmitted");
  listing.moderation = { flags, note: "", reviewedBy: null, reviewedAt: null, hold };
  if (flags.length) listing.status = "pending";
  else goLive(listing);
  await listing.save();
  if (listing.status === "live") await notifySavedSearches(listing._id, listing.agent ?? listing.owner);
  return flags;
}

const tellAgent = (agent: Id, title: string, body: string, link = "/agent/listings") => Notification.create({ user: agent, audience: "agent", kind: "mandate", title, body, link });

export async function confirmMandate(mandateId: Id, owner: UserDoc, meta: { ip: string; userAgent: string }) {
  const m = await Mandate.findById(mandateId);
  if (!m || !sameId(m.owner, owner._id)) fail(404, "Request not found.");
  if (m!.status !== "pending") fail(409, "This request has already been answered.");
  const listing = await Listing.findById(m!.listing);
  if (!listing) fail(404, "The agent has removed this listing.");
  const profile = await AgentProfile.findOne({ user: m!.agent }).lean<AgentProfileDoc>();
  if (!profile || profile.status !== "active" || !profile.areas.includes(listing!.area)) fail(409, "This agent can no longer manage this home.");

  m!.status = "active";
  m!.confirmedAt = new Date();
  m!.set("confirmation", { phone: owner.phone, ip: meta.ip, userAgent: meta.userAgent });
  await m!.save();
  await User.updateOne({ _id: owner._id }, { $addToSet: { roles: "landlord" } });
  await publish(listing);
  await tellAgent(m!.agent, "The owner confirmed", `“${listing!.title}” ${listing!.status === "live" ? "is now live." : "is with our team for a quick check."}`);
  return listing!;
}

export async function declineMandate(mandateId: Id, owner: UserDoc, reason: string, block: boolean) {
  const m = await Mandate.findById(mandateId);
  if (!m || !sameId(m.owner, owner._id)) fail(404, "Request not found.");
  if (m!.status !== "pending") fail(409, "This request has already been answered.");
  // Turning down new terms on a home already under management ends the arrangement.
  if (m!.confirmedAt) return endMandate(m!._id, "owner", reason || "The owner did not accept the new terms.");
  m!.status = "declined";
  m!.open = false;
  m!.endedAt = new Date();
  m!.endedBy = "owner";
  m!.reason = reason;
  await m!.save();
  if (block) await User.updateOne({ _id: owner._id }, { $set: { agentRequestsBlocked: true } });
  await Listing.updateOne(
    { _id: m!.listing, agent: m!.agent },
    { $set: { status: "rejected", "moderation.hold": "mandate", "moderation.note": `The owner did not allow this listing${reason ? `: ${reason}` : ""}` } },
  );
  await tellAgent(m!.agent, "The owner said no", reason || "The listing cannot go live.");
}

/**
 * Ends an agent's permission to let a home. A home the owner had confirmed goes back to the owner, paused.
 * Open viewings are cancelled and unsigned agreements the agent prepared are closed. Chats stay with the agent.
 * An agreement both sides already accepted can still be signed on the terms it states.
 */
export async function endMandate(mandateId: Id, by: "owner" | "agent" | "admin", reason: string) {
  const m = await Mandate.findById(mandateId);
  if (!m) fail(404, "Request not found.");
  if (!m!.open) fail(409, "This arrangement has already ended.");
  m!.status = "ended";
  m!.open = false;
  m!.endedAt = new Date();
  m!.endedBy = by;
  m!.reason = reason;
  await m!.save();

  const listing = await Listing.findById(m!.listing);
  if (!listing || !sameId(listing.agent, m!.agent)) return;

  if (!m!.confirmedAt) {
    // The owner never agreed, so there is nothing to hand over.
    listing.status = "rejected";
    listing.set("moderation.hold", "mandate");
    listing.set("moderation.note", "The request to the owner was withdrawn.");
    await listing.save();
    return;
  }

  await cancelViewings({ listing: listing._id, agent: m!.agent }, "The agent no longer manages this home.", false);
  await cancelAgreements({ listing: listing._id, agent: m!.agent }, ["draft", "sent", "changes_requested"], "The agent no longer manages this home.");
  for (const c of await Conversation.find({ listing: listing._id, agent: m!.agent }).select("_id").lean()) {
    await postEvent(c._id, { id: m!.agent, role: "landlord" }, "This home is no longer managed through this agent.", {
      kind: "mandate",
      title: "An agent no longer manages a home you asked about",
      link: `/messages/${c._id}`,
    });
  }

  const owner = await User.findById(listing.owner).select("phone").lean();
  listing.agent = null;
  listing.agentFee = null;
  listing.set("contact.phone", owner?.phone ?? "");
  if (["live", "pending", "expired", "awaiting_owner"].includes(listing.status)) listing.status = "paused";
  if (["agent", "mandate"].includes(listing.moderation?.hold ?? "")) {
    listing.set("moderation.hold", null);
    listing.set("moderation.note", "");
  }
  await listing.save();

  if (by !== "owner") {
    await Notification.create({ user: listing.owner, audience: "landlord", kind: "mandate", title: "An agent no longer manages your home", body: `“${listing.title}” is paused. You can resume it yourself from your dashboard.`, link: "/dashboard" });
  }
  if (by !== "agent") await tellAgent(m!.agent, by === "owner" ? "An owner ended your management" : "ToLet Dhaka ended a management arrangement", `${listing.title}${reason ? ` · ${reason}` : ""}`);
}

/* ------------------------------------------------------------------ */
/* Shared clean-up                                                     */
/* ------------------------------------------------------------------ */

/** Cancels upcoming viewings and tells the people who would otherwise travel. */
export async function cancelViewings(filter: Record<string, unknown>, reason: string, warn: boolean) {
  const rows = await Viewing.find({ ...filter, status: { $in: ["requested", "confirmed"] }, endsAt: { $gt: new Date() } });
  for (const v of rows) {
    v.status = "cancelled";
    v.cancelledBy = "landlord";
    v.reply = reason;
    await v.save();
    const body = `The visit on ${formatDateTime(v.startsAt)} is cancelled. ${reason}${warn ? " Please do not send money or meet them." : ""}`;
    await Notification.create({ user: v.tenant, audience: "tenant", kind: "viewing", title: "A viewing was cancelled", body, link: "/viewings" });
    await Notification.create({ user: managerOf(v), audience: managerMode(v), kind: "viewing", title: "A viewing was cancelled", body, link: "/viewings" });
  }
  return rows.length;
}

export async function cancelAgreements(filter: Record<string, unknown>, statuses: string[], note: string) {
  const rows = await Agreement.find({ ...filter, status: { $in: statuses } });
  for (const a of rows) {
    const wasDraft = a.status === "draft";
    a.status = "cancelled";
    a.events.push({ at: new Date(), by: null, action: "cancelled", note });
    await a.save();
    if (!wasDraft) await agreementEvent(a, null, `Agreement ${a.number} was cancelled. ${note}`, "A rental agreement was cancelled");
  }
}

/** Takes an agent's listings off the market with a hold that the agent cannot lift. */
export async function holdAgentListings(agentId: Id, note: string, filter: Record<string, unknown> = {}) {
  const res = await Listing.updateMany(
    { ...filter, agent: agentId, status: { $in: ["live", "pending"] } },
    { $set: { status: "paused", "moderation.hold": "agent", "moderation.note": note } },
  );
  return res.modifiedCount;
}
