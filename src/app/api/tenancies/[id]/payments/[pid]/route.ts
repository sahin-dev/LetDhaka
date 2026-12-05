import { z } from "zod";
import { assertId, assertMode, authed, fail, handler, parseBody } from "@/lib/api";
import { formatBDT } from "@/lib/format";
import { Notification, RentPayment } from "@/lib/models";
import { periodLabel } from "@/lib/rent";
import { nextReceiptNo, tenancyFor } from "@/lib/tenancy";

const Body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("confirm") }),
  z.object({ action: z.literal("reject"), note: z.string().trim().min(3, "Say why, so your tenant can check").max(300) }),
]);

/** The owner confirms a payment the tenant reported (issuing the receipt), or says it did not arrive. */
export const PATCH = handler(async (req, ctx: { params: Promise<{ id: string; pid: string }> }) => {
  const { id, pid } = await ctx.params;
  const user = await authed();
  const access = await tenancyFor(assertId(id), user._id);
  if (!access) fail(404, "Tenancy not found.");
  assertMode(user, access!.role);
  if (access!.role !== "landlord") fail(403, "Only the owner can confirm a payment.");
  const body = await parseBody(req, Body);
  const p = await RentPayment.findOne({ _id: assertId(pid), tenancy: access!.tenancy._id });
  if (!p) fail(404, "Payment not found.");
  const payment = p!;
  if (payment.status !== "reported") fail(409, payment.status === "confirmed" ? "This payment already has a receipt." : "This payment was marked as not received.");

  const link = `/tenancies/${id}`;
  if (body.action === "confirm") {
    payment.status = "confirmed";
    payment.receiptNo = await nextReceiptNo(payment.landlord, payment.paidOn);
    payment.confirmedAt = new Date();
    await payment.save();
    await Notification.create({
      user: payment.tenant,
      audience: "tenant",
      kind: "rent_receipt",
      title: `Receipt ${payment.receiptNo} for ${periodLabel(payment.period)} rent`,
      body: `Your owner confirmed ${formatBDT(payment.amount)}.`,
      link: `${link}/receipts/${payment._id}`,
    });
  } else {
    payment.status = "rejected";
    payment.note = body.note;
    await payment.save();
    await Notification.create({
      user: payment.tenant,
      audience: "tenant",
      kind: "rent_rejected",
      title: `Your owner has not received ${periodLabel(payment.period)} rent`,
      body: body.note,
      link,
    });
  }
  return { ok: true, status: payment.status, receiptNo: payment.receiptNo };
});
