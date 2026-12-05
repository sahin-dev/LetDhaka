import { z } from "zod";
import { authedAdmin, logAdmin } from "@/lib/admin";
import { assertId, fail, handler, parseBody } from "@/lib/api";
import { Review, User } from "@/lib/models";

const Body = z.object({ action: z.enum(["hide", "publish"]), note: z.string().trim().max(500).default("") });

/** Hide a review that breaks the rules (abuse, personal details, off-topic), or restore it. */
export const POST = handler(async (req, ctx: RouteContext<"/api/admin/reviews/[id]">) => {
  const { id } = await ctx.params;
  const admin = await authedAdmin();
  const { action, note } = await parseBody(req, Body);
  const review = await Review.findById(assertId(id));
  if (!review) fail(404, "Review not found.");
  const r = review!;
  const next = action === "hide" ? "hidden" : "published";
  if (r.status === next) fail(409, `This review is already ${next}.`);
  if (action === "hide" && note.length < 3) fail(400, "Record why the review is hidden.");
  r.status = next;
  r.moderationNote = action === "hide" ? note : "";
  await r.save();
  const reviewer = await User.findById(r.reviewer).select("name phone").lean();
  await logAdmin(admin, `review.${action}`, { type: "review", id: r._id, subject: r.reviewer, label: `Review by ${reviewer?.name || reviewer?.phone || "a member"}` }, note);
  return { ok: true, status: r.status };
});
