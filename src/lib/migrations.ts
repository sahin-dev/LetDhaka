import "server-only";
import { isValidObjectId } from "mongoose";
import { Agreement, Conversation, Notification, Tenancy } from "./models";

const LANDLORD_KINDS = new Set(["lead", "listing_approved", "listing_rejected", "listing_moderated", "listing_paused", "rent_reported"]);
const TENANT_KINDS = new Set(["saved_search", "listing_rented", "rent_receipt", "rent_rejected", "report_outcome"]);

/**
 * Notifications made before accounts were split carry no audience. Work it out from the kind, or from the
 * recipient's side of the chat, agreement or tenancy the link points to; anything unclear shows in both accounts.
 */
export async function backfillNotificationAudience() {
  const docs = await Notification.find({ audience: { $exists: false } }).select("user kind link").limit(5000).lean();
  if (!docs.length) return 0;
  const sideOf = async (link: string, user: string): Promise<"tenant" | "landlord" | "any"> => {
    if (link.startsWith("/dashboard")) return "landlord";
    if (link.startsWith("/my-home") || link.startsWith("/saved") || link.startsWith("/listings/")) return "tenant";
    const m = link.match(/^\/(messages|agreements|tenancies)\/([a-f0-9]{24})/);
    if (!m || !isValidObjectId(m[2])) return "any";
    const Model = { messages: Conversation, agreements: Agreement, tenancies: Tenancy }[m[1] as "messages"];
    const doc = await (Model as typeof Conversation).findById(m[2]).select("tenant landlord").lean();
    if (!doc) return "any";
    return String(doc.landlord) === user ? "landlord" : String(doc.tenant) === user ? "tenant" : "any";
  };
  const ops = [];
  for (const n of docs) {
    const audience = LANDLORD_KINDS.has(n.kind) ? "landlord" : TENANT_KINDS.has(n.kind) ? "tenant" : await sideOf(n.link ?? "", String(n.user));
    ops.push({ updateOne: { filter: { _id: n._id }, update: { $set: { audience } } } });
  }
  await Notification.bulkWrite(ops);
  return ops.length;
}

/** A chat is now unique per tenant, listing and agent, so the old two-field index has to go. */
export async function migrateForAgents() {
  await Conversation.collection.dropIndex("listing_1_tenant_1").catch(() => {});
  await Conversation.createIndexes();
}
