import { z } from "zod";
import { assertId, assertMode, authed, fail, handler, parseBody } from "@/lib/api";
import { modeOf } from "@/lib/account-mode";
import { LEAD_STATUS, type LeadStatus } from "@/lib/constants";
import { Conversation } from "@/lib/models";
import { isManager, managerMode } from "@/lib/roles-on-record";

const Body = z.object({
  status: z.enum(Object.keys(LEAD_STATUS) as [LeadStatus, ...LeadStatus[]]).optional(),
  note: z.string().trim().max(500).optional(),
});

/** Whoever handles the lead moves it through their pipeline and keeps a private note on it. */
export const POST = handler(async (req, ctx: RouteContext<"/api/conversations/[id]/status">) => {
  const { id } = await ctx.params;
  const user = await authed();
  if (modeOf(user) !== "agent") assertMode(user, "landlord");
  const body = await parseBody(req, Body);
  const convo = await Conversation.findById(assertId(id));
  if (!convo || !isManager(convo, user._id)) fail(404, "Lead not found.");
  assertMode(user, managerMode(convo!));
  if (body.status) convo!.status = body.status;
  if (body.note !== undefined) convo!.note = body.note;
  await convo!.save();
  return { ok: true, status: convo!.status };
});
