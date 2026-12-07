import { z } from "zod";
import { assertId, authed, fail, handler, parseBody } from "@/lib/api";
import { loadAgreementFor } from "@/lib/agreement-access";
import { agentFeeOf, type AgreementAgent } from "@/lib/agreements";
import { ensureConversation } from "@/lib/conversations";
import { plainFee } from "@/lib/fees";
import { formatPhone, normalizePhone } from "@/lib/format";
import { Agreement, Conversation, Listing, User } from "@/lib/models";
import { isManager, sameId } from "@/lib/roles-on-record";

const Body = z.union([
  z.object({ conversationId: z.string() }),
  z.object({ phone: z.string().min(6).max(20), name: z.string().trim().min(2).max(80) }),
]);

/**
 * Whoever prepares the agreement chooses who the agreement is for: someone who already enquired, or anyone by phone number.
 * A person who has never used ToLet Dhaka gets an account for that number; they see the agreement
 * once they log in with it.
 */
export const POST = handler(async (req, ctx: RouteContext<"/api/agreements/[id]/tenant">) => {
  const { id } = await ctx.params;
  const user = await authed();
  const body = await parseBody(req, Body);
  const { a, manages } = await loadAgreementFor(id, user);
  if (!manages) fail(403, `Only the ${a.agent ? "agent" : "owner"} can choose the tenant.`);
  if (a.status !== "draft") fail(409, "The tenant can only be changed while the agreement is a draft.");

  let tenantId;
  let conversationId;
  let occupants: number | null = null;
  if ("conversationId" in body) {
    const convo = await Conversation.findById(assertId(body.conversationId)).lean();
    if (!convo || !isManager(convo, user._id) || String(convo.agent ?? "") !== String(a.agent ?? "") || !sameId(convo.listing, a.listing)) fail(404, "That enquiry is not about this home.");
    tenantId = convo!.tenant;
    conversationId = convo!._id;
    occupants = convo!.leadForm?.members ?? null;
  } else {
    const phone = normalizePhone(body.phone);
    if (!phone) fail(400, "Enter a valid Bangladeshi mobile number, e.g. 01712-345678.");
    if (phone === user.phone) fail(400, "That is your own number.");
    if (a.agent && phone === (await User.findById(a.landlord).select("phone").lean())?.phone) fail(400, "That is the owner’s number.");
    let tenant = await User.findOne({ phone });
    if (!tenant) tenant = await User.create({ phone, name: body.name, roles: ["tenant"] });
    else if (!tenant.name) await User.updateOne({ _id: tenant._id }, { $set: { name: body.name } });
    const listing = await Listing.findById(a.listing).select("agentFee").lean();
    const convo = await ensureConversation({ _id: a.listing, owner: a.landlord, agent: a.agent, agentFee: listing?.agentFee ?? (a.terms?.agent ? agentFeeOf(a.terms.agent as AgreementAgent) : null) }, tenant._id);
    tenantId = tenant._id;
    conversationId = convo._id;
  }

  const clash = await Agreement.exists({ _id: { $ne: a._id }, conversation: conversationId, status: { $nin: ["cancelled", "executed"] } });
  if (clash) fail(409, "There is already an agreement in progress with this tenant for this home.");

  const tenant = await User.findById(tenantId).select("name phone").lean();
  // The charge in the text is the one this tenant was shown when they first got in touch.
  if (a.agent && a.terms?.agent) {
    const quoted = plainFee((await Conversation.findById(conversationId).select("feeQuote").lean())?.feeQuote);
    if (quoted) {
      const { name, phone, capPercent } = a.terms.agent;
      a.set("terms.agent", { name, phone, capPercent, feeType: quoted.type, feeValue: quoted.value, payer: quoted.payer, tenantPortion: quoted.tenantPortion });
    }
  }
  a.tenant = tenantId!;
  a.conversation = conversationId!;
  a.set("terms.tenantName", "name" in body ? body.name : tenant?.name ?? "");
  a.set("terms.tenantPhone", formatPhone(tenant!.phone));
  if (occupants && !a.terms?.occupants) a.set("terms.occupants", occupants);
  a.events.push({ at: new Date(), by: user._id, action: "tenant_set", note: tenant?.name ?? "" });
  await a.save();
  return { ok: true };
});
