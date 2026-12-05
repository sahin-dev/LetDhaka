import { z } from "zod";
import { authed, fail, handler, parseBody } from "@/lib/api";
import { loadAgreementFor } from "@/lib/agreement-access";
import { canonicalTerms, hashTerms, missingTerms } from "@/lib/agreements";
import { postEvent } from "@/lib/conversations";
import { Notification } from "@/lib/models";
import { assertListingFree } from "@/lib/tenancy";

const Body = z.object({
  action: z.enum(["send", "withdraw", "accept", "request_changes", "cancel"]),
  note: z.string().trim().max(1000).default(""),
});

/**
 * draft ──send──▶ sent ──accept──▶ signing ──(both sign)──▶ executed
 *   ▲               │
 *   └─withdraw──────┤
 * changes_requested ◀─request_changes
 * Any state before "executed" can be cancelled by either party.
 */
export const POST = handler(async (req, ctx: RouteContext<"/api/agreements/[id]/action">) => {
  const { id } = await ctx.params;
  const user = await authed();
  const { action, note } = await parseBody(req, Body);
  const { a, role } = await loadAgreementFor(id, user);
  const link = `/agreements/${a._id}`;
  const actor = { id: user._id, role };
  const event = async (text: string, title: string) => {
    if (!a.tenant) return;
    if (a.conversation) await postEvent(a.conversation, actor, text, { kind: "agreement", title, link });
    else await Notification.create({ user: role === "landlord" ? a.tenant : a.landlord, audience: role === "landlord" ? "tenant" : "landlord", kind: "agreement", title, body: text, link });
  };

  switch (action) {
    case "send": {
      if (role !== "landlord") fail(403, "Only the owner can send the agreement.");
      if (!["draft", "changes_requested"].includes(a.status)) fail(409, "This agreement has already been sent.");
      if (!a.tenant) fail(400, "Choose the tenant before sending the agreement.");
      const missing = missingTerms(canonicalTerms(a.terms ?? {}));
      if (missing.length) fail(400, `Add the ${missing.join(", ")} before sending.`);
      const busy = await assertListingFree(a.listing, a.terms?.startDate ?? "");
      if (busy) fail(409, busy);
      a.status = "sent";
      a.events.push({ at: new Date(), by: user._id, action: "sent", note: `Revision ${a.revision}` });
      await a.save();
      await event(`Sent rental agreement ${a.number} for review`, "You have a rental agreement to review");
      break;
    }
    case "withdraw": {
      if (role !== "landlord") fail(403, "Only the owner can withdraw the agreement.");
      if (a.status !== "sent") fail(409, "Only an agreement waiting for the tenant can be withdrawn.");
      a.status = "draft";
      a.events.push({ at: new Date(), by: user._id, action: "withdrawn", note });
      await a.save();
      await event(`Withdrew agreement ${a.number} to make changes`, "The owner is updating your agreement");
      break;
    }
    case "request_changes": {
      if (role !== "tenant") fail(403, "Only the tenant can request changes.");
      if (a.status !== "sent") fail(409, "This agreement is not waiting for your review.");
      if (note.length < 3) fail(400, "Tell the owner what you would like to change.");
      a.status = "changes_requested";
      a.changeRequest = { note, at: new Date() };
      a.events.push({ at: new Date(), by: user._id, action: "changes_requested", note });
      await a.save();
      await event(`Asked for changes to agreement ${a.number}: ${note}`, "The tenant asked for changes to the agreement");
      break;
    }
    case "accept": {
      if (role !== "tenant") fail(403, "Only the tenant can accept the agreement.");
      if (a.status !== "sent") fail(409, "This agreement is not waiting for your review.");
      // From here on the text is fixed: both signatures are bound to this hash.
      a.contentHash = hashTerms(a.terms ?? {});
      a.status = "signing";
      a.events.push({ at: new Date(), by: user._id, action: "accepted", note: `Content hash ${a.contentHash}` });
      await a.save();
      await event(`Agreed to the terms of ${a.number}. It is ready to sign.`, "The tenant accepted the agreement. Please sign it.");
      break;
    }
    case "cancel": {
      if (["executed", "cancelled"].includes(a.status)) fail(409, a.status === "executed" ? "A signed agreement cannot be cancelled here." : "Already cancelled.");
      a.status = "cancelled";
      a.events.push({ at: new Date(), by: user._id, action: "cancelled", note });
      await a.save();
      await event(`Cancelled agreement ${a.number}${note ? `: ${note}` : ""}`, "A rental agreement was cancelled");
      break;
    }
  }
  return { ok: true, status: a.status };
});
