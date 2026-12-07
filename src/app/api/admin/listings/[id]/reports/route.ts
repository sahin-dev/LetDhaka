import { z } from "zod";
import { authedAdmin, logAdmin } from "@/lib/admin";
import { assertId, fail, handler, parseBody } from "@/lib/api";
import { Listing, Notification, Report } from "@/lib/models";
import { managerMode, managerOf } from "@/lib/roles-on-record";

const Body = z.object({
  action: z.enum(["dismiss", "pause", "remove"]),
  note: z.string().trim().max(500).default(""),
});

const RESOLUTION = { dismiss: "No action needed", pause: "Listing paused", remove: "Listing removed" } as const;

/**
 * One decision on all open reports about a listing. Each reporter hears the outcome once;
 * pausing or removing puts the listing on hold, so the owner has to edit it and pass review to return.
 */
export const POST = handler(async (req, ctx: RouteContext<"/api/admin/listings/[id]/reports">) => {
  const { id } = await ctx.params;
  const admin = await authedAdmin();
  const { action, note } = await parseBody(req, Body);
  const open = await Report.find({ listing: assertId(id), status: "open" }).select("reporter").lean();
  if (!open.length) fail(409, "These reports were already handled. Refresh to see the queue.");

  const listing = await Listing.findById(id);
  if (!listing && action !== "dismiss") fail(409, "The owner deleted this listing. Dismiss the reports to close them.");
  if (listing && action !== "dismiss") {
    if (!["live", "paused", "pending", "expired"].includes(listing.status)) fail(409, `This listing is ${listing.status} already. Dismiss the reports to close them.`);
    const reason = note || (action === "pause" ? "Paused after tenant reports" : "Removed after tenant reports");
    listing.status = action === "pause" ? "paused" : "rejected";
    listing.moderation.hold = "admin";
    listing.moderation.note = reason;
    listing.moderation.reviewedBy = admin._id;
    listing.moderation.reviewedAt = new Date();
    await listing.save();
    await Notification.create({
      user: managerOf(listing),
      audience: managerMode(listing),
      kind: "listing_moderated",
      title: action === "pause" ? "Your listing was paused" : "Your listing was removed",
      body: `${listing.title}: ${reason}. Edit the listing to send it for review again, or contact support if this is a mistake.`,
      link: `${listing.agent ? "/agent" : "/dashboard"}/listings/${listing._id}/edit`,
    });
  }

  const resolution = listing ? RESOLUTION[action] : "Listing deleted by the owner";
  await Report.updateMany(
    { _id: { $in: open.map((r) => r._id) } },
    { $set: { status: action === "dismiss" ? "dismissed" : "actioned", resolution, reviewedBy: admin._id, reviewedAt: new Date() } },
  );
  for (const reporter of new Set(open.map((r) => String(r.reporter)))) {
    await Notification.create({
      user: reporter,
      audience: "tenant",
      kind: "report_outcome",
      title: "Thanks for your report",
      body: action === "dismiss" ? "We reviewed the listing and it meets our rules." : `We took action: ${resolution.toLowerCase()}.`,
      link: "",
    });
  }
  await logAdmin(admin, `report.${action}`, { type: "listing", id, subject: listing ? managerOf(listing) : null, label: listing?.title ?? "Deleted listing" }, note || `${open.length} report${open.length === 1 ? "" : "s"}`);
  return { ok: true, closed: open.length };
});
