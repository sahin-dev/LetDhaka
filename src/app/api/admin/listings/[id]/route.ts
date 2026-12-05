import { z } from "zod";
import { authedAdmin, logAdmin } from "@/lib/admin";
import { assertId, fail, handler, parseBody } from "@/lib/api";
import { goLive, notifySavedSearches } from "@/lib/listings";
import { Listing, Notification, User } from "@/lib/models";

const Body = z.object({
  action: z.enum(["approve", "reject", "pause", "takedown", "reinstate"]),
  note: z.string().trim().max(500).default(""),
});

/** Which listing states each decision can start from. Anything else is a stale screen or a second admin. */
const FROM: Record<z.infer<typeof Body>["action"], string[]> = {
  approve: ["pending"],
  reject: ["pending"],
  pause: ["live"],
  takedown: ["live", "paused", "pending", "expired"],
  reinstate: ["paused", "rejected"],
};

const OWNER_MESSAGE = {
  approve: { title: "Your listing is live", kind: "listing_approved" },
  reject: { title: "Your listing needs changes", kind: "listing_rejected" },
  pause: { title: "Your listing was paused", kind: "listing_moderated" },
  takedown: { title: "Your listing was taken down", kind: "listing_moderated" },
  reinstate: { title: "Your listing is live again", kind: "listing_approved" },
} as const;

/** Admin decisions on a listing: review-queue approve/reject, and pause, take down or reinstate at any time. */
export const POST = handler(async (req, ctx: RouteContext<"/api/admin/listings/[id]">) => {
  const { id } = await ctx.params;
  const admin = await authedAdmin();
  const { action, note } = await parseBody(req, Body);
  const listing = await Listing.findById(assertId(id));
  if (!listing) fail(404, "Listing not found.");
  const l = listing!;

  if (!FROM[action].includes(l.status)) fail(409, `This listing is ${l.status} now. Refresh to see its latest state.`);
  if (["reject", "pause", "takedown"].includes(action) && note.length < 3) fail(400, "Give the owner a reason. It is shown to them.");
  if (action === "reinstate" && l.moderation?.hold !== "admin") fail(409, "Only listings that ToLet Dhaka took down can be reinstated here. The owner can resume their own paused listings.");
  if (action === "reinstate" || action === "approve") {
    const owner = await User.findById(l.owner).select("status").lean();
    if (owner?.status === "suspended") fail(409, "The owner's account is suspended. Restore the account first.");
  }

  l.moderation.reviewedBy = admin._id;
  l.moderation.reviewedAt = new Date();
  l.moderation.note = note;
  if (action === "approve" || action === "reinstate") {
    goLive(l);
    l.moderation.flags = [];
    l.moderation.hold = null;
  } else {
    l.status = action === "pause" ? "paused" : "rejected";
    l.moderation.hold = "admin";
  }
  await l.save();

  const live = action === "approve" || action === "reinstate";
  await Notification.create({
    user: l.owner,
    audience: "landlord",
    kind: OWNER_MESSAGE[action].kind,
    title: OWNER_MESSAGE[action].title,
    body: live ? l.title : `${l.title}: ${note}. Edit the listing to send it for review again.`,
    link: live ? `/listings/${l._id}` : `/dashboard/listings/${l._id}/edit`,
  });
  if (action === "approve") await notifySavedSearches(l._id, l.owner);
  await logAdmin(admin, `listing.${action}`, { type: "listing", id: l._id, subject: l.owner, label: l.title }, note);
  return { ok: true, status: l.status };
});
