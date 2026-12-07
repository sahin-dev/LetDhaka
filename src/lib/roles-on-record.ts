/**
 * Who a person is on a record. A listing, chat or viewing has a legal owner (`owner` / `landlord`) and,
 * optionally, an agent. Whoever handles it day to day (the "manager") is the agent if there is one,
 * otherwise the owner. An owner who appointed an agent has no part in that agent's chats and viewings.
 *
 * Every "may this person do that?" check goes through here. Do not compare ids inline.
 */
import type { MemberMode } from "./account-mode";

export const sameId = (a: unknown, b: unknown) => !!a && !!b && String(a) === String(b);

type Handled = { owner?: unknown; landlord?: unknown; agent?: unknown };

/** The id of whoever handles a listing, chat or viewing. */
export const managerOf = <T>(r: { owner?: T; landlord?: T; agent?: T | null }): T => (r.agent ?? r.landlord ?? r.owner) as T;

/** The account the manager works in for this record. */
export const managerMode = (r: Handled): "landlord" | "agent" => (r.agent ? "agent" : "landlord");

export const isManager = (r: Handled, userId: unknown) => sameId(managerOf(r), userId);

/**
 * A person's side of a chat or viewing. The "landlord" side means the handling side: the agent
 * where there is one. Null if the person takes no part in it.
 */
export function sideOf(r: Handled & { tenant?: unknown }, userId: unknown): "tenant" | "landlord" | null {
  if (sameId(r.tenant, userId)) return "tenant";
  return isManager(r, userId) ? "landlord" : null;
}

export const modeForSide = (r: Handled, side: "tenant" | "landlord"): MemberMode => (side === "tenant" ? "tenant" : managerMode(r));

/** Database filter for the chats and viewings that belong to one of the person's accounts. */
export function recordsOf(mode: MemberMode, userId: unknown) {
  if (mode === "tenant") return { tenant: userId };
  return mode === "agent" ? { agent: userId } : { landlord: userId, agent: null };
}

/** Database filter for the listings one of the person's accounts handles. */
export function listingsOf(mode: "landlord" | "agent", userId: unknown) {
  return mode === "agent" ? { agent: userId } : { owner: userId, agent: null };
}

export type AgreementRole = "tenant" | "landlord" | "agent";

/** Agreements: the owner and tenant are the parties who sign; an agent prepares it for the owner. */
export function agreementRole(a: { landlord?: unknown; tenant?: unknown; agent?: unknown }, userId: unknown): AgreementRole | null {
  if (sameId(a.agent, userId)) return "agent";
  if (sameId(a.landlord, userId)) return "landlord";
  return sameId(a.tenant, userId) ? "tenant" : null;
}

/** Who prepares, edits and sends the agreement. */
export const managesAgreement = (a: { agent?: unknown }, role: AgreementRole) => role === (a.agent ? "agent" : "landlord");
