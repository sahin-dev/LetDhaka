import { randomBytes } from "node:crypto";
import { z } from "zod";
import { authedAs, fail, handler, parseBody } from "@/lib/api";
import { PLANS, type PlanKey } from "@/lib/constants";
import { paymentMode } from "@/lib/payments";
import { grantPlan } from "@/lib/trust";

const Body = z.object({ plan: z.enum(Object.keys(PLANS) as [PlanKey, ...PlanKey[]]) });

/** Checkout for ToLet Plus. See lib/payments.ts for how a real gateway plugs in. */
export const POST = handler(async (req) => {
  const { plan } = await parseBody(req, Body);
  // Owner plans are bought from the owner account, tenant plans from the tenant account.
  const user = await authedAs(PLANS[plan].audience as "tenant" | "landlord");
  const mode = paymentMode();
  if (mode === "off") fail(503, "Payments are not available yet. Please try again later.");
  if (mode === "live") fail(501, "The payment gateway is configured but not connected yet. See lib/payments.ts.");
  const sub = await grantPlan(user._id, plan, "demo", `demo_${randomBytes(6).toString("hex")}`);
  return { ok: true, endsAt: sub.endsAt.toISOString(), demo: true };
});
