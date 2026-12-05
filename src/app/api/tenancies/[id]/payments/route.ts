import { z } from "zod";
import { assertId, assertMode, authed, fail, handler, parseBody } from "@/lib/api";
import { PAYMENT_METHODS, PAYMENT_NEEDS_REF, type PaymentMethod } from "@/lib/constants";
import { formatBDT } from "@/lib/format";
import { Listing, Notification, RentPayment, User } from "@/lib/models";
import { periodLabel } from "@/lib/rent";
import { addMonthsYmd, nextReceiptNo, tenancyFor, todayYmd } from "@/lib/tenancy";

const money = z.number().int().min(0).max(10_000_000);
const Body = z.object({
  period: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Choose the month this payment is for"),
  rent: money,
  serviceCharge: money.default(0),
  other: money.default(0),
  otherNote: z.string().trim().max(120).default(""),
  method: z.enum(Object.keys(PAYMENT_METHODS) as [PaymentMethod, ...PaymentMethod[]]),
  reference: z.string().trim().max(60).default(""),
  paidOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose the date it was paid"),
  note: z.string().trim().max(300).default(""),
});

/**
 * Owner records a payment → a numbered receipt is issued at once (Rent Control Act 1991, s.13).
 * Tenant reports a payment → it waits for the owner to confirm, and the receipt is issued then.
 */
export const POST = handler(async (req, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  const user = await authed();
  const access = await tenancyFor(assertId(id), user._id);
  if (!access) fail(404, "Tenancy not found.");
  assertMode(user, access!.role);
  const { tenancy, role } = access!;
  const b = await parseBody(req, Body);

  const today = todayYmd();
  const amount = b.rent + b.serviceCharge + b.other;
  if (amount <= 0) fail(400, "Enter the amount paid.");
  if (b.paidOn > today) fail(400, "The payment date cannot be in the future.");
  if (b.period < tenancy.startDate.slice(0, 7)) fail(400, "That month is before the tenancy started.");
  if (b.period > addMonthsYmd(today, 3).slice(0, 7)) fail(400, "You can record rent up to 3 months ahead.");
  if (tenancy.status === "ended" && role === "tenant") fail(409, "This tenancy has ended. Ask the owner to record any late payment.");
  if (role === "tenant" && PAYMENT_NEEDS_REF.includes(b.method) && !b.reference) {
    fail(400, `Add the ${b.method === "cheque" ? "cheque number" : "transaction ID"} so the owner can find the payment.`);
  }

  const confirmed = role === "landlord";
  const payment = await RentPayment.create({
    tenancy: tenancy._id,
    landlord: tenancy.landlord,
    tenant: tenancy.tenant,
    ...b,
    amount,
    status: confirmed ? "confirmed" : "reported",
    reportedBy: role,
    receiptNo: confirmed ? await nextReceiptNo(tenancy.landlord, b.paidOn) : "",
    confirmedAt: confirmed ? new Date() : null,
  });

  const [listing, me] = await Promise.all([Listing.findById(tenancy.listing).select("title").lean(), User.findById(user._id).select("name").lean()]);
  const link = `/tenancies/${tenancy._id}`;
  const month = periodLabel(b.period);
  if (confirmed) {
    await Notification.create({
      user: tenancy.tenant,
      audience: "tenant",
      kind: "rent_receipt",
      title: `Receipt ${payment.receiptNo} for ${month} rent`,
      body: `${formatBDT(amount)} received for ${listing?.title ?? "your home"}.`,
      link: `${link}/receipts/${payment._id}`,
    });
  } else {
    await Notification.create({
      user: tenancy.landlord,
      audience: "landlord",
      kind: "rent_reported",
      title: `${me?.name || "Your tenant"} says they paid ${month} rent`,
      body: `${formatBDT(amount)} by ${PAYMENT_METHODS[b.method]}${b.reference ? `, ref ${b.reference}` : ""}. Confirm it to issue the receipt.`,
      link,
    });
  }
  return { id: String(payment._id), status: payment.status, receiptNo: payment.receiptNo };
});
