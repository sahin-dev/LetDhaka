import "server-only";
import type { Types } from "mongoose";
import { agentFeeOf, type AgreementAgent } from "./agreements";
import { feeShares } from "./fees";
import { formatBDT } from "./format";
import { Counter, Notification, Settlement, type AgreementDoc, type SettlementDoc } from "./models";
import { sameId, type AgreementRole } from "./roles-on-record";

type Id = Types.ObjectId | string;
export type Payer = "tenant" | "owner";

const yearNow = () => new Date(Date.now() + 6 * 3_600_000).getUTCFullYear();

async function nextNumber(key: string) {
  const c = await Counter.findOneAndUpdate({ key }, { $inc: { seq: 1 } }, { upsert: true, returnDocument: "after" }).lean();
  return String(c?.seq ?? 1).padStart(4, "0");
}

/**
 * Records what the agent is owed once an agreement is signed by both parties. Safe to call again:
 * there is exactly one settlement per agreement. The amount comes from the signed text.
 */
export async function createSettlement(a: Pick<AgreementDoc, "_id" | "number" | "listing" | "landlord" | "tenant" | "agent" | "terms">) {
  const block = a.terms?.agent as AgreementAgent | undefined;
  if (!a.agent || !block?.name) return null;
  const existing = await Settlement.findOne({ agreement: a._id });
  if (existing) return existing;
  const fee = agentFeeOf(block);
  const rent = a.terms!.monthlyRent;
  const { amount, tenant, owner } = feeShares(fee, rent, block.capPercent);
  if (amount <= 0) return null;

  const year = yearNow();
  let s;
  try {
    s = await Settlement.create({
      number: `AS-${year}-${await nextNumber(`settlement:${year}`)}`,
      agreement: a._id,
      agreementNumber: a.number,
      listing: a.listing,
      agent: a.agent,
      owner: a.landlord,
      tenant: a.tenant!,
      fee,
      rentBasis: rent,
      amount,
      shares: { tenant, owner },
      events: [{ at: new Date(), by: null, text: `Created from signed agreement ${a.number}` }],
    });
  } catch (err) {
    const winner = await Settlement.findOne({ agreement: a._id });
    if (winner) return winner;
    throw err;
  }

  const link = `/settlements/${s._id}`;
  const tell = (user: Id, audience: AgreementRole, body: string) => Notification.create({ user, audience, kind: "settlement", title: `Agent charge ${s.number}`, body, link });
  if (tenant) await tell(s.tenant, "tenant", `Your share of the agent’s charge is ${formatBDT(tenant)}.`);
  if (owner) await tell(s.owner, "landlord", `Your share of the agent’s charge is ${formatBDT(owner)}.`);
  await tell(s.agent, "agent", `${formatBDT(amount)} is due to you for agreement ${a.number}.`);
  return s;
}

type Money = Pick<SettlementDoc, "shares" | "payments" | "amount" | "status">;

export function paidBy(s: Money, payer: Payer, includeReported = false) {
  return s.payments.filter((p) => p.payer === payer && (p.status === "confirmed" || (includeReported && p.status === "reported"))).reduce((sum, p) => sum + p.amount, 0);
}

/** Still to be paid by this side, counting reports waiting for the agent when `includeReported`. */
export const outstanding = (s: Money, payer: Payer, includeReported = false) => Math.max(0, (s.shares?.[payer] ?? 0) - paidBy(s, payer, includeReported));

export const paidTotal = (s: Money) => paidBy(s, "tenant") + paidBy(s, "owner");

/** due, part_paid or paid from the money received. Disputed, waived and void are decisions and are left alone. */
export function moneyStatus(s: Money) {
  if (!outstanding(s, "tenant") && !outstanding(s, "owner")) return "paid" as const;
  return paidTotal(s) > 0 ? ("part_paid" as const) : ("due" as const);
}

export const isOpenSettlement = (status: string) => status === "due" || status === "part_paid";

export function settlementRole(s: { agent: unknown; owner: unknown; tenant: unknown }, userId: unknown): AgreementRole | null {
  if (sameId(s.agent, userId)) return "agent";
  if (sameId(s.owner, userId)) return "landlord";
  return sameId(s.tenant, userId) ? "tenant" : null;
}

export const nextSettlementReceipt = async (agentId: Id) => `${yearNow()}/${await nextNumber(`agent-receipt:${agentId}:${yearNow()}`)}`;
