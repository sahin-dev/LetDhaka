import { z } from "zod";
import { assertId, authedAs, fail, handler, parseBody } from "@/lib/api";
import { LEAD_STATUS, type LeadStatus } from "@/lib/constants";
import { Conversation } from "@/lib/models";

const Body = z.object({ status: z.enum(Object.keys(LEAD_STATUS) as [LeadStatus, ...LeadStatus[]]) });

/** Landlord moves a lead through their pipeline. */
export const POST = handler(async (req, ctx: RouteContext<"/api/conversations/[id]/status">) => {
  const { id } = await ctx.params;
  const user = await authedAs("landlord");
  const { status } = await parseBody(req, Body);
  const res = await Conversation.updateOne({ _id: assertId(id), landlord: user._id }, { $set: { status } });
  if (res.matchedCount === 0) fail(404, "Lead not found.");
  return { ok: true, status };
});
