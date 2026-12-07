import { z } from "zod";
import { authed, fail, handler, parseBody } from "@/lib/api";
import { loadAgreementFor } from "@/lib/agreement-access";
import { canonicalTerms } from "@/lib/agreements";

const Terms = z.object({
  landlordName: z.string().trim().max(80),
  landlordPhone: z.string().trim().max(20),
  tenantName: z.string().trim().max(80),
  tenantPhone: z.string().trim().max(20),
  propertyAddress: z.string().trim().max(300),
  propertyDescription: z.string().trim().max(300),
  monthlyRent: z.number().int().min(0).max(5_000_000),
  serviceCharge: z.number().int().min(0).max(1_000_000),
  securityDeposit: z.number().int().min(0).max(50_000_000),
  utilities: z.string().trim().max(500),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a start date"),
  termMonths: z.number().int().min(1).max(120),
  rentDueDay: z.number().int().min(1).max(28),
  noticeMonths: z.number().int().min(0).max(12),
  occupants: z.number().int().min(1).max(30).nullable(),
  clauses: z.array(z.string().trim().min(1).max(1500)).max(40),
  specialTerms: z.string().trim().max(3000),
});

/** Whoever prepares the agreement edits the draft. Allowed only before the tenant accepts it. The agent's charge is not editable. */
export const PATCH = handler(async (req, ctx: RouteContext<"/api/agreements/[id]">) => {
  const { id } = await ctx.params;
  const user = await authed();
  const { a, manages } = await loadAgreementFor(id, user);
  if (!manages) fail(403, a.agent ? "Only the agent can edit this agreement." : "Only the owner can edit the agreement.");
  if (!["draft", "changes_requested"].includes(a.status)) fail(409, "Withdraw the agreement to edit it, or start a new one if it has been accepted.");
  const terms = await parseBody(req, z.object({ terms: Terms }));
  a.set("terms", canonicalTerms({ ...terms.terms, ...(a.agent ? { landlordPhone: "", agent: a.terms?.agent } : {}) }));
  a.revision += 1;
  a.events.push({ at: new Date(), by: user._id, action: "edited", note: `Revision ${a.revision}` });
  await a.save();
  return { ok: true, revision: a.revision };
});
