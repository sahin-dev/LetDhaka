/**
 * Agent charges. The one place the amount is worked out, so the listing page, the agreement and the
 * settlement always agree. Money is whole taka. Client-safe: no server imports.
 */
import { formatBDT } from "./format";

export const FEE_PAYERS = { tenant: "Tenant pays", owner: "Owner pays", split: "Shared by tenant and owner" } as const;
export type FeePayer = keyof typeof FEE_PAYERS;

export type AgentFee = {
  type: "fixed" | "percent";
  /** Taka for a fixed charge; percent of one month's rent otherwise. */
  value: number;
  payer: FeePayer;
  /** Tenant's share in percent, used when payer is "split". */
  tenantPortion: number;
};

export const DEFAULT_FEE: AgentFee = { type: "percent", value: 50, payer: "tenant", tenantPortion: 50 };
export const DEFAULT_MAX_FEE_PERCENT = 100;

/** Copies the fee out of a database document (or anything with extra fields) as a plain object. */
export function plainFee(f: unknown): AgentFee | null {
  const v = f as Partial<AgentFee> | null | undefined;
  if (!v?.type || typeof v.value !== "number") return null;
  return { type: v.type, value: v.value, payer: v.payer ?? "tenant", tenantPortion: v.tenantPortion ?? 50 };
}

/** The charge in taka for a home let at `rent`, never above `capPercent` of one month's rent. */
export function feeAmount(fee: AgentFee, rent: number, capPercent = DEFAULT_MAX_FEE_PERCENT) {
  const raw = fee.type === "fixed" ? fee.value : (rent * fee.value) / 100;
  return Math.max(0, Math.round(Math.min(raw, (rent * capPercent) / 100)));
}

export function feeShares(fee: AgentFee, rent: number, capPercent = DEFAULT_MAX_FEE_PERCENT) {
  const amount = feeAmount(fee, rent, capPercent);
  const portion = fee.payer === "tenant" ? 100 : fee.payer === "owner" ? 0 : fee.tenantPortion;
  const tenant = Math.round((amount * portion) / 100);
  return { amount, tenant, owner: amount - tenant };
}

/** Why a fee cannot be used for a home at `rent`, or null if it can. */
export function feeProblem(fee: AgentFee, rent: number, capPercent = DEFAULT_MAX_FEE_PERCENT) {
  if (!Number.isInteger(fee.value) || fee.value < 0) return "Enter the charge as a whole number.";
  if (fee.type === "percent" && fee.value > capPercent) return `The charge cannot be more than ${capPercent}% of one month's rent.`;
  if (fee.type === "fixed" && rent > 0 && fee.value > Math.round((rent * capPercent) / 100)) {
    return `For this rent the charge cannot be more than ${formatBDT(Math.round((rent * capPercent) / 100))}.`;
  }
  if (fee.payer === "split" && (fee.tenantPortion < 1 || fee.tenantPortion > 99)) return "When the charge is shared, the tenant's share must be between 1% and 99%.";
  return null;
}

/** "50% of one month's rent" or "৳10,000" */
export const feeRate = (fee: AgentFee) => (fee.type === "percent" ? `${fee.value}% of one month’s rent` : formatBDT(fee.value));

export function payerText(fee: AgentFee) {
  if (fee.payer === "tenant") return "paid by the tenant";
  if (fee.payer === "owner") return "paid by the owner";
  return `shared: tenant ${fee.tenantPortion}%, owner ${100 - fee.tenantPortion}%`;
}
