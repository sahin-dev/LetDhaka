import { z } from "zod";
import { assertId, authedAs, fail, handler, parseBody } from "@/lib/api";
import { AGENT_ONLY_REASONS, OWNER_ONLY_REASONS, REPORT_REASONS, type ReportReason } from "@/lib/constants";
import { Listing, Notification, Report } from "@/lib/models";
import { managerMode, managerOf, sameId } from "@/lib/roles-on-record";

const Body = z.object({
  reason: z.enum(Object.keys(REPORT_REASONS) as [ReportReason, ...ReportReason[]]),
  details: z.string().trim().max(1000).default(""),
});

export const POST = handler(async (req, ctx: RouteContext<"/api/listings/[id]/report">) => {
  const { id } = await ctx.params;
  const user = await authedAs("tenant");
  const body = await parseBody(req, Body);
  const listing = await Listing.findById(assertId(id));
  if (!listing) fail(404, "Listing not found.");
  if (sameId(listing!.owner, user._id) || sameId(listing!.agent, user._id)) fail(400, "You cannot report your own listing.");
  if ((listing!.agent ? OWNER_ONLY_REASONS : AGENT_ONLY_REASONS).includes(body.reason)) fail(400, "That reason does not apply to this listing.");

  const exists = await Report.exists({ listing: id, reporter: user._id });
  if (exists) fail(409, "You have already reported this listing. Our team is reviewing it.");
  await Report.create({ listing: id, reporter: user._id, ...body });

  // Two independent "already rented" reports pause the listing until the owner confirms (SRS UC-04).
  if (body.reason === "rented" && listing!.status === "live") {
    const count = await Report.countDocuments({ listing: id, reason: "rented", status: "open" });
    if (count >= 2) {
      listing!.status = "paused";
      listing!.moderation.flags = Array.from(new Set([...(listing!.moderation.flags ?? []), "reported_rented"]));
      await listing!.save();
      await Notification.create({
        user: managerOf(listing!),
        audience: managerMode(listing!),
        kind: "listing_paused",
        title: "Your listing was paused",
        body: `Tenants reported “${listing!.title}” as already rented. Resume it from your dashboard if it is still available.`,
        link: listing!.agent ? "/agent/listings" : "/dashboard",
      });
    }
  }
  return { ok: true };
});
