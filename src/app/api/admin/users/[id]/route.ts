import { z } from "zod";
import { authedAdmin, reinstateUser, suspendUser } from "@/lib/admin";
import { assertId, fail, handler, parseBody } from "@/lib/api";

const Body = z.object({ action: z.enum(["suspend", "reinstate"]), note: z.string().trim().max(500).default("") });

/** Suspend or restore a member account. */
export const POST = handler(async (req, ctx: RouteContext<"/api/admin/users/[id]">) => {
  const { id } = await ctx.params;
  const admin = await authedAdmin();
  const { action, note } = await parseBody(req, Body);
  if (action === "suspend") {
    if (note.length < 3) fail(400, "Record why the account is suspended.");
    return { ok: true, ...(await suspendUser(admin, assertId(id), note)) };
  }
  await reinstateUser(admin, assertId(id), note);
  return { ok: true };
});
