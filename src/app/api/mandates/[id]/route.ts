import { z } from "zod";
import { askOwner, assertSmsAllowed, confirmMandate, declineMandate, endMandate, requireAgentProfile } from "@/lib/agents";
import { clientIp } from "@/lib/agreement-access";
import { assertId, assertMode, authed, fail, handler, parseBody } from "@/lib/api";
import { Mandate } from "@/lib/models";
import { sameId } from "@/lib/roles-on-record";

const reason = z.string().trim().max(500).default("");
const Body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("confirm") }),
  z.object({ action: z.literal("decline"), reason, block: z.boolean().default(false) }),
  z.object({ action: z.literal("end"), reason }),
  z.object({ action: z.literal("resend") }),
]);

/** The owner confirms or declines an agent's request; either side can end it; the agent can send the request again. */
export const POST = handler(async (req, ctx: RouteContext<"/api/mandates/[id]">) => {
  const { id } = await ctx.params;
  const user = await authed();
  const body = await parseBody(req, Body);
  const m = await Mandate.findById(assertId(id)).lean();
  const asOwner = !!m && sameId(m.owner, user._id);
  const asAgent = !!m && sameId(m.agent, user._id);
  if (!asOwner && !asAgent) fail(404, "Request not found.");
  assertMode(user, asOwner ? "landlord" : "agent");
  const mandate = m!;

  if (body.action === "confirm") {
    if (!asOwner) fail(403, "Only the owner can confirm.");
    const listing = await confirmMandate(mandate._id, user, { ip: clientIp(req), userAgent: (req.headers.get("user-agent") ?? "").slice(0, 300) });
    return { ok: true, listingStatus: listing.status };
  }
  if (body.action === "decline") {
    if (!asOwner) fail(403, "Only the owner can decline.");
    await declineMandate(mandate._id, user, body.reason, body.block);
  } else if (body.action === "end") {
    await endMandate(mandate._id, asOwner ? "owner" : "agent", body.reason);
  } else {
    if (!asAgent) fail(403, "Only the agent can send the request again.");
    await requireAgentProfile(user._id);
    if (mandate.status !== "pending") fail(409, "The owner has already answered.");
    await assertSmsAllowed(user._id, mandate.owner);
    await askOwner(mandate._id);
  }
  return { ok: true };
});
