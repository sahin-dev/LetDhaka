/*
 * Rental agreements: template, canonical hashing and tamper-evident sealing.
 * No "server-only" import so the seed script can use it; never import it from a client component.
 *
 * How the protection works:
 * 1. When the tenant accepts the text, `contentHash` = SHA-256 of the canonical terms. The model then refuses edits.
 * 2. Each signature stores the hash of the text that person saw and confirmed with an SMS code.
 * 3. When both have signed, `seal.hmac` = HMAC-SHA256 (server secret) over the content hash and every signature.
 * `verifyAgreement` recomputes all three, so a change made directly in the database is detected.
 */
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { formatBDT } from "./format";

export type AgreementTerms = {
  landlordName: string;
  landlordPhone: string;
  tenantName: string;
  tenantPhone: string;
  propertyAddress: string;
  propertyDescription: string;
  monthlyRent: number;
  serviceCharge: number;
  securityDeposit: number;
  utilities: string;
  startDate: string;
  termMonths: number;
  rentDueDay: number;
  noticeMonths: number;
  occupants: number | null;
  clauses: string[];
  specialTerms: string;
  /** Present when an agent manages the home: who they are and what they charge. */
  agent?: AgreementAgent;
};

export type AgreementAgent = {
  name: string;
  phone: string;
  feeType: "fixed" | "percent";
  feeValue: number;
  payer: "tenant" | "owner" | "split";
  tenantPortion: number;
  capPercent: number;
};

export type SignatureRecord = {
  party: "landlord" | "tenant";
  user: unknown;
  name: string;
  phone: string;
  signedAt: Date | string;
  ip?: string;
  userAgent?: string;
  contentHash: string;
  method?: string;
};

const TERM_KEYS: (keyof AgreementTerms)[] = [
  "landlordName",
  "landlordPhone",
  "tenantName",
  "tenantPhone",
  "propertyAddress",
  "propertyDescription",
  "monthlyRent",
  "serviceCharge",
  "securityDeposit",
  "utilities",
  "startDate",
  "termMonths",
  "rentDueDay",
  "noticeMonths",
  "occupants",
  "clauses",
  "specialTerms",
];

function sealSecret() {
  const s = process.env.AGREEMENT_SEAL_SECRET ?? process.env.SESSION_SECRET;
  if (!s && process.env.NODE_ENV === "production") throw new Error("AGREEMENT_SEAL_SECRET or SESSION_SECRET must be set in production");
  return s ?? "dev-only-insecure-secret-change-me-0123456789";
}

const sha256 = (s: string) => createHash("sha256").update(s, "utf8").digest("hex");

/** Plain object with a fixed key order and normalised values, so the same terms always hash the same. */
export function canonicalTerms(t: Partial<AgreementTerms> | Record<string, unknown>): AgreementTerms {
  const src = t as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const k of TERM_KEYS) {
    const v = src[k];
    if (k === "clauses") out[k] = Array.isArray(v) ? v.map((c) => String(c).trim()) : [];
    else if (k === "occupants") out[k] = v === null || v === undefined || v === "" ? null : Number(v);
    else if (["monthlyRent", "serviceCharge", "securityDeposit", "termMonths", "rentDueDay", "noticeMonths"].includes(k)) out[k] = Number(v ?? 0);
    else out[k] = String(v ?? "").trim();
  }
  // Added only when there is an agent, so agreements without one hash exactly as they always did.
  const agent = src.agent as Partial<AgreementAgent> | null | undefined;
  if (agent?.name) {
    out.agent = {
      name: String(agent.name),
      phone: String(agent.phone ?? ""),
      feeType: agent.feeType,
      feeValue: Number(agent.feeValue ?? 0),
      payer: agent.payer,
      tenantPortion: Number(agent.tenantPortion ?? 50),
      capPercent: Number(agent.capPercent ?? 100),
    };
  }
  return out as AgreementTerms;
}

export const agentFeeOf = (a: AgreementAgent) => ({ type: a.feeType, value: a.feeValue, payer: a.payer, tenantPortion: a.tenantPortion });

export function hashTerms(t: Partial<AgreementTerms> | Record<string, unknown>) {
  return sha256(JSON.stringify(canonicalTerms(t)));
}

function canonicalSignatures(sigs: SignatureRecord[]) {
  return [...sigs]
    .sort((a, b) => a.party.localeCompare(b.party))
    .map((s) => ({
      party: s.party,
      user: String(s.user),
      name: s.name,
      phone: s.phone,
      signedAt: new Date(s.signedAt).toISOString(),
      ip: s.ip ?? "",
      userAgent: s.userAgent ?? "",
      contentHash: s.contentHash,
      method: s.method ?? "sms_otp",
    }));
}

type Sealable = { number: string; listing: unknown; landlord: unknown; tenant?: unknown; contentHash: string; signatures: SignatureRecord[] };

export function computeSeal(a: Sealable) {
  const hash = sha256(
    JSON.stringify({
      number: a.number,
      listing: String(a.listing),
      landlord: String(a.landlord),
      tenant: String(a.tenant),
      contentHash: a.contentHash,
      signatures: canonicalSignatures(a.signatures),
    }),
  );
  const hmac = createHmac("sha256", sealSecret()).update(hash).digest("hex");
  return { hash, hmac };
}

export type Verification = {
  intact: boolean;
  termsMatch: boolean;
  signaturesMatch: boolean;
  sealValid: boolean | null; // null until both have signed
};

export function verifyAgreement(a: Sealable & { terms: Record<string, unknown>; seal?: { hash?: string | null; hmac?: string | null } | null }): Verification {
  const termsMatch = !!a.contentHash && hashTerms(a.terms) === a.contentHash;
  const signaturesMatch = a.signatures.every((s) => s.contentHash === a.contentHash);
  let sealValid: boolean | null = null;
  if (a.seal?.hmac) {
    const { hash, hmac } = computeSeal(a);
    const expected = Buffer.from(hmac, "hex");
    const stored = Buffer.from(a.seal.hmac, "hex");
    sealValid = hash === a.seal.hash && expected.length === stored.length && timingSafeEqual(expected, stored);
  }
  return { intact: termsMatch && signaturesMatch && sealValid !== false, termsMatch, signaturesMatch, sealValid };
}

export function agreementNumber(now = new Date()) {
  return `TLD-${now.getUTCFullYear()}-${randomBytes(3).toString("hex").toUpperCase()}`;
}

export function defaultClauses(t: Pick<AgreementTerms, "rentDueDay" | "securityDeposit" | "noticeMonths">) {
  return [
    `The Tenant shall pay the monthly rent in advance on or before day ${t.rentDueDay} of each month. The Landlord shall give a signed receipt for every payment, as section 13 of the Premises Rent Control Act 1991 requires; a numbered receipt issued through ToLet Dhaka is given for each payment the Landlord records there.`,
    `The security deposit of ${formatBDT(t.securityDeposit)} is refundable within 30 days after the Tenant hands back the keys, less any unpaid rent, unpaid bills or documented damage beyond normal wear and tear.`,
    "The Tenant shall pay electricity, gas and water bills for the period of occupation as set out above, and show paid bills on request.",
    "The Tenant shall not sublet the premises or any part of it, or use it for any purpose other than residence, without the Landlord’s written consent.",
    `Either party may end this agreement by giving ${t.noticeMonths} ${t.noticeMonths === 1 ? "month’s" : "months’"} written notice. Notice sent through ToLet Dhaka messages counts as written notice.`,
    "The Tenant shall keep the premises clean and in good condition and shall not make structural changes. The Landlord is responsible for major repairs, including plumbing, wiring and roof leaks.",
    "The Landlord may enter the premises for inspection or repairs after giving at least 24 hours’ notice, except in an emergency.",
    "The Tenant shall follow the building’s rules and shall not keep illegal or dangerous goods or carry out any unlawful activity on the premises.",
    "The rent may be revised only by mutual written agreement, and not more than once in any 12-month period.",
    "Any dispute shall first be settled by discussion. If that fails, it shall be settled under the laws of Bangladesh.",
  ];
}

export function draftTerms(input: {
  landlordName: string;
  landlordPhone: string;
  tenantName: string;
  tenantPhone: string;
  address: string;
  description: string;
  rent: number;
  serviceCharge: number;
  advanceMonths: number;
  utilities: string;
  startDate: string;
  termMonths: number;
  occupants: number | null;
}): AgreementTerms {
  const base = {
    landlordName: input.landlordName,
    landlordPhone: input.landlordPhone,
    tenantName: input.tenantName,
    tenantPhone: input.tenantPhone,
    propertyAddress: input.address,
    propertyDescription: input.description,
    monthlyRent: input.rent,
    serviceCharge: input.serviceCharge,
    securityDeposit: input.rent * input.advanceMonths,
    utilities: input.utilities,
    startDate: input.startDate,
    termMonths: input.termMonths,
    rentDueDay: 5,
    noticeMonths: 2,
    occupants: input.occupants,
    specialTerms: "",
  };
  return { ...base, clauses: defaultClauses(base) };
}

/** Missing fields that block sending the agreement to the tenant. */
export function missingTerms(t: AgreementTerms) {
  const missing: string[] = [];
  if (t.landlordName.length < 2) missing.push("landlord’s full name");
  if (t.tenantName.length < 2) missing.push("tenant’s full name");
  if (t.propertyAddress.length < 5) missing.push("property address");
  if (!t.monthlyRent) missing.push("monthly rent");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(t.startDate)) missing.push("start date");
  if (!t.clauses.length) missing.push("at least one clause");
  return missing;
}

/** First day after the tenancy ends, as YYYY-MM-DD. */
export function tenancyEnd(t: Pick<AgreementTerms, "startDate" | "termMonths">) {
  const d = new Date(`${t.startDate}T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + t.termMonths);
  return d.toISOString().slice(0, 10);
}
