import { SCAM_PATTERNS } from "./constants";

/** A Bangladeshi mobile number written in Latin or Bangla digits, with or without spaces and dashes. */
const PHONE = /(?:\+?88[\s-]?)?0[\s-]?1[\s-]?[3-9](?:[\s-]?\d){8}/;
const toLatin = (s: string) => s.replace(/[০-৯]/g, (d) => String(d.charCodeAt(0) - 0x09e6));

/**
 * What to send to the admin queue. In chats with an agent, a phone number is also flagged: it can be
 * a way round the agent. That kind is for review only and is not shown to either side as a warning.
 */
export function flagMessage(body: string, withAgent: boolean): { flagged: boolean; flagReason: "scam" | "contact" } {
  if (SCAM_PATTERNS.some((r) => r.test(body))) return { flagged: true, flagReason: "scam" };
  if (withAgent && PHONE.test(toLatin(body))) return { flagged: true, flagReason: "contact" };
  return { flagged: false, flagReason: "scam" };
}
