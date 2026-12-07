import { z } from "zod";
import { authedAdmin, logAdmin } from "@/lib/admin";
import { assertId, fail, handler, parseBody } from "@/lib/api";
import { formatBDT } from "@/lib/format";
import { Notification, Settlement } from "@/lib/models";
import { moneyStatus, paidBy } from "@/lib/settlements";

const share = z.number().int().min(0).max(5_000_000);
const Body = z.object({
  action: z.enum(["uphold", "adjust", "waive", "void"]),
  tenant: share.optional(),
  owner: share.optional(),
  note: z.string().trim().min(3, "Give the reason. Everyone on the charge sees it.").max(500),
});

/** Admin decision on a disputed charge. `void` also works on an open charge made in error. */
export const POST = handler(async (req, ctx: RouteContext<"/api/admin/settlements/[id]">) => {
  const { id } = await ctx.params;
  const admin = await authedAdmin();
  const body = await parseBody(req, Body);
  const found = await Settlement.findById(assertId(id));
  if (!found) fail(404, "Charge not found.");
  const s = found!;
  const allowed = body.action === "void" ? ["disputed", "due", "part_paid"] : ["disputed"];
  if (!allowed.includes(s.status)) fail(409, `This charge is ${s.status.replace("_", " ")}. Refresh to see its latest state.`);

  let text: string;
  if (body.action === "adjust") {
    if (body.tenant === undefined || body.owner === undefined) fail(400, "Enter both new shares.");
    const tenant = body.tenant!;
    const owner = body.owner!;
    // A decision can lower a charge, never raise it above what the signed agreement states.
    if (tenant > (s.shares?.tenant ?? 0) || owner > (s.shares?.owner ?? 0)) fail(400, "Neither side can be asked for more than before.");
    if (tenant < paidBy(s, "tenant") || owner < paidBy(s, "owner")) fail(400, "A share cannot be lower than what that side already paid.");
    s.set("shares", { tenant, owner });
    s.amount = tenant + owner;
    s.status = moneyStatus(s);
    text = `Charge changed to ${formatBDT(s.amount)} (tenant ${formatBDT(tenant)}, owner ${formatBDT(owner)})`;
  } else if (body.action === "uphold") {
    s.status = moneyStatus(s);
    text = "The charge stands as agreed";
  } else {
    s.status = body.action === "waive" ? "waived" : "void";
    text = body.action === "waive" ? "The remaining charge is waived" : "The charge is void";
  }
  // Nothing more can be confirmed on a closed charge.
  if (["waived", "void", "paid"].includes(s.status)) for (const p of s.payments) if (p.status === "reported") p.status = "rejected";
  if (s.dispute?.at && !s.dispute.resolvedAt) {
    s.set("dispute.resolvedAt", new Date());
    s.set("dispute.resolvedBy", admin._id);
    s.set("dispute.resolution", `${text}. ${body.note}`);
  }
  s.events.push({ at: new Date(), by: admin._id, text: `ToLet Dhaka: ${text}. ${body.note}` });
  await s.save();

  const people = [
    [s.tenant, "tenant"],
    [s.owner, "landlord"],
    [s.agent, "agent"],
  ] as const;
  for (const [user, audience] of people) {
    await Notification.create({ user, audience, kind: "settlement", title: `Decision on charge ${s.number}`, body: `${text}. ${body.note}`, link: `/settlements/${s._id}` });
  }
  await logAdmin(admin, "settlement.resolve", { type: "settlement", id: s._id, subject: s.agent, label: s.number }, `${text}. ${body.note}`);
  return { ok: true, status: s.status };
});
