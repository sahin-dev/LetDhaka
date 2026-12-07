import { z } from "zod";
import { authed, fail, handler, parseBody } from "@/lib/api";
import { PAYMENT_METHODS, PAYMENT_NEEDS_REF, type PaymentMethod } from "@/lib/constants";
import { formatBDT } from "@/lib/format";
import { Notification } from "@/lib/models";
import { loadSettlementFor } from "@/lib/settlement-access";
import { isOpenSettlement, moneyStatus, nextSettlementReceipt, outstanding } from "@/lib/settlements";
import { todayYmd } from "@/lib/tenancy";

const Body = z.object({
  payer: z.enum(["tenant", "owner"]).optional(),
  amount: z.number().int().min(1).max(5_000_000),
  method: z.enum(Object.keys(PAYMENT_METHODS) as [PaymentMethod, ...PaymentMethod[]]),
  reference: z.string().trim().max(60).default(""),
  paidOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose the payment date"),
});

/**
 * The tenant or owner reports paying their share; it waits for the agent to confirm.
 * The agent records money received directly, and the receipt is issued at once.
 */
export const POST = handler(async (req, ctx: RouteContext<"/api/settlements/[id]/payments">) => {
  const { id } = await ctx.params;
  const user = await authed();
  const body = await parseBody(req, Body);
  const { s, role } = await loadSettlementFor(id, user);
  if (!isOpenSettlement(s.status)) fail(409, s.status === "disputed" ? "Payments wait until the dispute is decided." : "Nothing is due on this charge.");
  const payer = role === "agent" ? body.payer : role === "tenant" ? ("tenant" as const) : ("owner" as const);
  if (!payer) fail(400, "Say who paid.");
  const who = payer!;
  if (body.paidOn > todayYmd()) fail(400, "The payment date cannot be in the future.");
  if (PAYMENT_NEEDS_REF.includes(body.method) && !body.reference) fail(400, "Add the transaction or cheque number.");
  const left = outstanding(s, who, true);
  if (body.amount > left) fail(400, left ? `Only ${formatBDT(left)} is left for the ${who} to pay.` : `The ${who} has nothing left to pay.`);

  const confirmed = role === "agent";
  s.payments.push({
    payer: who,
    amount: body.amount,
    method: body.method,
    reference: body.reference,
    paidOn: body.paidOn,
    status: confirmed ? "confirmed" : "reported",
    receiptNo: confirmed ? await nextSettlementReceipt(s.agent) : "",
    confirmedAt: confirmed ? new Date() : null,
  });
  s.events.push({ at: new Date(), by: user._id, text: `${formatBDT(body.amount)} ${confirmed ? `received from the ${who}` : `reported paid by the ${who}`}` });
  if (confirmed) s.status = moneyStatus(s);
  await s.save();

  const link = `/settlements/${s._id}`;
  if (confirmed) {
    await Notification.create({
      user: who === "tenant" ? s.tenant : s.owner,
      audience: who === "tenant" ? "tenant" : "landlord",
      kind: "settlement",
      title: `Receipt for ${formatBDT(body.amount)}`,
      body: `Agent charge ${s.number}`,
      link,
    });
  } else {
    await Notification.create({
      user: s.agent,
      audience: "agent",
      kind: "settlement",
      title: `The ${who} says they paid ${formatBDT(body.amount)}`,
      body: `Charge ${s.number}. Confirm it to issue the receipt.`,
      link,
    });
  }
  return { ok: true, status: s.status };
});
