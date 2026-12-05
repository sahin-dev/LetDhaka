import { z } from "zod";
import { authedAdmin, logAdmin } from "@/lib/admin";
import { assertId, fail, handler, parseBody } from "@/lib/api";
import { Notification, User } from "@/lib/models";

const Body = z.object({ action: z.enum(["approve", "reject"]), note: z.string().trim().max(300).default("") });

/** Admin decision on a National ID submission. */
export const POST = handler(async (req, ctx: RouteContext<"/api/admin/identity/[id]">) => {
  const { id } = await ctx.params;
  const admin = await authedAdmin();
  const { action, note } = await parseBody(req, Body);
  if (action === "reject" && note.length < 3) fail(400, "Tell the person why, so they can fix it.");
  const user = await User.findById(assertId(id));
  if (!user) fail(404, "User not found.");
  if (user!.identity?.status !== "pending") fail(409, "This submission has already been reviewed.");

  user!.set("identity.status", action === "approve" ? "verified" : "rejected");
  user!.set("identity.reviewedAt", new Date());
  user!.set("identity.reviewedBy", admin._id);
  user!.set("identity.note", note);
  if (action === "approve" && user!.identity?.fullName && !user!.name) user!.name = user!.identity.fullName;
  await user!.save();
  await Notification.create({
    user: user!._id,
    kind: "identity",
    title: action === "approve" ? "Your National ID is verified" : "We could not verify your ID",
    body: action === "approve" ? "Owners and tenants now see the ID verified mark on your profile." : note,
    link: "/account",
  });
  await logAdmin(admin, `identity.${action}`, { type: "user", id: user!._id, subject: user!._id, label: user!.name || user!.phone }, note);
  return { ok: true };
});
