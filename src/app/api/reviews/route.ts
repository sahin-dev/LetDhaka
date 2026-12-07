import { z } from "zod";
import { authed, fail, handler, parseBody } from "@/lib/api";
import { loadAgreementFor } from "@/lib/agreement-access";
import { REVIEW_CRITERIA } from "@/lib/constants";
import { Listing, Review } from "@/lib/models";

const Body = z.object({
  agreementId: z.string(),
  rating: z.number().int().min(1).max(5),
  scores: z.record(z.string(), z.number().int().min(1).max(5)),
  comment: z.string().trim().max(1500).default(""),
});

/**
 * Leave a private review of the other party to a signed agreement.
 * Only possible once the tenancy has started, once per agreement, and it cannot be edited afterwards.
 * The person reviewed never sees it (see lib/trust.ts).
 */
export const POST = handler(async (req) => {
  const user = await authed();
  const body = await parseBody(req, Body);
  const { a, role } = await loadAgreementFor(body.agreementId, user);
  if (role === "agent") fail(403, "Reviews are between the tenant and the owner.");
  if (a.status !== "executed") fail(409, "You can leave a review once the agreement is signed by both parties.");
  const start = a.terms?.startDate ?? "";
  if (!start || start > new Date().toISOString().slice(0, 10)) fail(409, "You can leave a review once the tenancy has started.");

  const revieweeRole = role === "landlord" ? "tenant" : "landlord";
  const allowed = Object.keys(REVIEW_CRITERIA[revieweeRole]);
  const scores = Object.fromEntries(Object.entries(body.scores).filter(([k]) => allowed.includes(k)));
  if (Object.keys(scores).length !== allowed.length) fail(400, "Rate every question.");
  if (await Review.exists({ agreement: a._id, reviewer: user._id })) fail(409, "You have already reviewed this tenancy.");

  const listing = await Listing.findById(a.listing).select("area").lean();
  await Review.create({
    agreement: a._id,
    reviewer: user._id,
    reviewee: role === "landlord" ? a.tenant : a.landlord,
    revieweeRole,
    rating: body.rating,
    scores,
    comment: body.comment,
    area: listing?.area ?? "",
    tenancyStart: start,
    tenancyMonths: a.terms?.termMonths ?? 0,
  });
  return { ok: true };
});
