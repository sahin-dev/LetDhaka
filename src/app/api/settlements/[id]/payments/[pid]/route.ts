import { z } from "zod";
import { authed, fail, handler, parseBody } from "@/lib/api";
import { formatBDT } from "@/lib/format";
import { Notification } from "@/lib/models";
import { loadSettlementFor } from "@/lib/settlement-access";
import { isOpenSettlement, moneyStatus, nextSettlementReceipt } from "@/lib/settlements";

const Body = z.object({ action: z.enum(["confirm", "reject"]) });

/** The agent confirms a payment that was reported (issuing the receipt), or says it did not arrive. */
export const POST = handler(async (req, ctx: RouteContext<"/api/settlements/[id]/payments/[pid]">) => {
  const { id, pid } = await ctx.params;
  const user = await authed();
  const { action } = await parseBody(req, Body);
  const { s, role } = await loadSettlementFor(id, user);
  if (role !== "agent") fail(403, "Only the agent can confirm a payment.");
  if (!isOpenSettlement(s.status)) fail(409, "This charge is not open.");
  const payment = s.payments.id(pid);
  if (!payment) fail(404, "Payment not found.");
  const p = payment!;
  if (p.status !== "reported") fail(409, "This payment has already been answered.");

  p.status = action === "confirm" ? "confirmed" : "rejected";
  if (action === "confirm") {
    p.receiptNo = await nextSettlementReceipt(s.agent);
    p.confirmedAt = new Date();
    s.status = moneyStatus(s);
  }
  s.events.push({ at: new Date(), by: user._id, text: `${formatBDT(p.amount)} from the ${p.payer} ${action === "confirm" ? "confirmed" : "marked as not received"}` });
  await s.save();
  await Notification.create({
    user: p.payer === "tenant" ? s.tenant : s.owner,
    audience: p.payer === "tenant" ? "tenant" : "landlord",
    kind: "settlement",
    title: action === "confirm" ? `Your agent confirmed ${formatBDT(p.amount)}` : `Your agent has not received ${formatBDT(p.amount)}`,
    body: action === "confirm" ? `Receipt ${p.receiptNo}` : "Check the transaction number, or open a dispute.",
    link: `/settlements/${s._id}`,
  });
  return { ok: true, status: s.status, receiptNo: p.receiptNo };
});
