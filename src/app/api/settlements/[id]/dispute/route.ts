import { z } from "zod";
import { authed, fail, handler, parseBody } from "@/lib/api";
import { Notification } from "@/lib/models";
import { loadSettlementFor } from "@/lib/settlement-access";
import { isOpenSettlement } from "@/lib/settlements";

const Body = z.object({ reason: z.string().trim().min(10, "Explain the problem in at least 10 characters").max(1000) });

/** Anyone on the charge can ask ToLet Dhaka to decide it. */
export const POST = handler(async (req, ctx: RouteContext<"/api/settlements/[id]/dispute">) => {
  const { id } = await ctx.params;
  const user = await authed();
  const { reason } = await parseBody(req, Body);
  const { s, role } = await loadSettlementFor(id, user);
  if (!isOpenSettlement(s.status)) fail(409, s.status === "disputed" ? "A dispute is already open." : "This charge is closed. Contact support.");
  s.status = "disputed";
  s.set("dispute", { by: user._id, role, reason, at: new Date(), resolvedAt: null, resolvedBy: null, resolution: "" });
  s.events.push({ at: new Date(), by: user._id, text: `Dispute opened: ${reason}` });
  await s.save();
  const people = [
    [s.tenant, "tenant"],
    [s.owner, "landlord"],
    [s.agent, "agent"],
  ] as const;
  for (const [to, audience] of people) {
    if (audience === role) continue;
    await Notification.create({
      user: to,
      audience,
      kind: "settlement",
      title: `Dispute on charge ${s.number}`,
      body: "ToLet Dhaka will look at it. Payments wait until then.",
      link: `/settlements/${s._id}`,
    });
  }
  return { ok: true };
});
