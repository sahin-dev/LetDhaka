import { NextResponse } from "next/server";
import { authedAdmin, logAdmin } from "@/lib/admin";
import { assertId, fail, handler } from "@/lib/api";
import { decryptNid } from "@/lib/identity";
import { User } from "@/lib/models";

/**
 * The full NID number of a pending submission, for comparing with the card photo.
 * It is never put in the page; each reveal is written to the audit log.
 */
export const POST = handler(async (_req, ctx: RouteContext<"/api/admin/identity/[id]/reveal">) => {
  const { id } = await ctx.params;
  const admin = await authedAdmin();
  const user = await User.findById(assertId(id)).select("+identity.nidEncrypted identity.status name phone").lean();
  if (!user) fail(404, "User not found.");
  if (user!.identity?.status !== "pending") fail(409, "The number is only shown while the submission is waiting for review.");
  const nid = user!.identity?.nidEncrypted ? decryptNid(user!.identity.nidEncrypted) : null;
  if (!nid) fail(422, "This number cannot be decrypted. Check IDENTITY_SECRET, or reject and ask the person to submit again.");
  await logAdmin(admin, "identity.reveal", { type: "user", id: user!._id, subject: user!._id, label: user!.name || user!.phone });
  return NextResponse.json({ nid }, { headers: { "Cache-Control": "no-store" } });
});
