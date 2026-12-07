import "server-only";
import type { Types } from "mongoose";
import { getArea } from "./areas";
import { PLANS, REVIEW_CRITERIA, type PlanKey, type ReviewRole } from "./constants";
import { Agreement, Conversation, Review, Subscription, Viewing, type ReviewDoc } from "./models";

type Id = Types.ObjectId | string;

/* ---------------- Subscriptions ---------------- */

export async function activeSubscription(userId: Id, plan: PlanKey) {
  return Subscription.findOne({ user: userId, plan, status: "active", endsAt: { $gt: new Date() } })
    .sort({ endsAt: -1 })
    .lean();
}

export async function activePlans(userId: Id) {
  const subs = await Subscription.find({ user: userId, status: "active", endsAt: { $gt: new Date() } }).lean();
  const out: Partial<Record<PlanKey, Date>> = {};
  for (const s of subs) {
    const k = s.plan as PlanKey;
    if (!out[k] || out[k]! < s.endsAt) out[k] = s.endsAt;
  }
  return out;
}

/** Starts a plan, or extends the current one so paying early never loses days. */
export async function grantPlan(userId: Id, plan: PlanKey, provider: string, paymentRef: string) {
  const current = await activeSubscription(userId, plan);
  const startsAt = current ? new Date(current.endsAt) : new Date();
  const endsAt = new Date(startsAt.getTime() + PLANS[plan].days * 86_400_000);
  return Subscription.create({ user: userId, plan, startsAt, endsAt, amount: PLANS[plan].price, provider, paymentRef });
}

/* ---------------- Review visibility ---------------- */

/**
 * Reviews are double-blind: the person reviewed never sees them.
 * They are shown only to someone deciding whether to rent with that person:
 *  - an owner with ToLet Plus, about a tenant who has contacted them, booked a viewing or has an agreement with them;
 *  - a tenant with ToLet Plus, about an owner whose home they are looking at.
 */
export type TrustView =
  | { state: "none" } // nothing to show (own profile, or signed out)
  | { state: "locked"; count: number; plan: PlanKey }
  | { state: "visible"; count: number; average: number | null; criteria: { key: string; label: string; average: number }[]; reviews: ReviewItem[] };

export type ReviewItem = {
  id: string;
  rating: number;
  comment: string;
  context: string;
  createdAt: string;
  scores: { label: string; value: number }[];
};

async function hasRelationship(landlordId: Id, tenantId: Id) {
  const [c, v, a] = await Promise.all([
    // Chats and visits an agent handled give the owner no relationship with the tenant; a prepared agreement does.
    Conversation.exists({ landlord: landlordId, tenant: tenantId, agent: null }),
    Viewing.exists({ landlord: landlordId, tenant: tenantId, agent: null }),
    Agreement.exists({ landlord: landlordId, tenant: tenantId }),
  ]);
  return !!(c || v || a);
}

function summarise(role: ReviewRole, docs: ReviewDoc[]): Extract<TrustView, { state: "visible" }> {
  const criteriaLabels = REVIEW_CRITERIA[role] as Record<string, string>;
  const avg = (xs: number[]) => (xs.length ? Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 10) / 10 : null);
  const scoreOf = (d: ReviewDoc, k: string) => {
    const s = d.scores as unknown as Map<string, number> | Record<string, number> | undefined;
    return s instanceof Map ? s.get(k) : s?.[k];
  };
  return {
    state: "visible",
    count: docs.length,
    average: avg(docs.map((d) => d.rating)),
    criteria: Object.entries(criteriaLabels)
      .map(([key, label]) => ({ key, label, average: avg(docs.map((d) => scoreOf(d, key)).filter((x): x is number => typeof x === "number")) }))
      .filter((c): c is { key: string; label: string; average: number } => c.average !== null),
    reviews: docs.map((d) => {
      const area = getArea(d.area)?.name;
      const start = d.tenancyStart ? new Date(`${d.tenancyStart}T00:00:00Z`) : null;
      const period = start
        ? `${start.toLocaleDateString("en-GB", { month: "short", year: "numeric", timeZone: "UTC" })}${d.tenancyMonths ? ` · ${d.tenancyMonths} months` : ""}`
        : "";
      return {
        id: String(d._id),
        rating: d.rating,
        comment: d.comment,
        context: [role === "tenant" ? "Previous landlord" : "Previous tenant", area, period].filter(Boolean).join(" · "),
        createdAt: new Date(d.createdAt).toISOString(),
        scores: Object.entries(criteriaLabels)
          .map(([k, label]) => ({ label, value: scoreOf(d, k) }))
          .filter((s): s is { label: string; value: number } => typeof s.value === "number"),
      };
    }),
  };
}

/** What `viewerId` may see about the reviews of `subjectId` in the given role. */
export async function trustViewFor(viewerId: Id | null | undefined, subjectId: Id, role: ReviewRole): Promise<TrustView> {
  if (!viewerId || String(viewerId) === String(subjectId)) return { state: "none" };
  const filter = { reviewee: subjectId, revieweeRole: role, status: "published", reviewer: { $ne: viewerId } };
  const plan: PlanKey = role === "tenant" ? "landlord_plus" : "tenant_plus";

  if (role === "tenant" && !(await hasRelationship(viewerId, subjectId))) return { state: "none" };

  const [count, sub] = await Promise.all([Review.countDocuments(filter), activeSubscription(viewerId, plan)]);
  if (!sub) return { state: "locked", count, plan };
  const docs = await Review.find(filter).sort({ createdAt: -1 }).limit(20).lean<ReviewDoc[]>();
  return summarise(role, docs);
}
