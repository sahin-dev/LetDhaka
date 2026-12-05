import { z } from "zod";
import { authed, fail, handler, parseBody } from "@/lib/api";
import { MODE_HOME, modeOf } from "@/lib/account-mode";
import { User } from "@/lib/models";

const Body = z.object({ mode: z.enum(["tenant", "landlord"]) });

/** Switches between the tenant and owner accounts. The first switch to owner opens the owner account. */
export const POST = handler(async (req) => {
  const user = await authed();
  if (modeOf(user) === "admin") fail(403, "Admin accounts cannot switch to a tenant or owner account.");
  const { mode } = await parseBody(req, Body);
  const update: Record<string, unknown> = { $set: { activeRole: mode } };
  if (mode === "landlord") update.$addToSet = { roles: "landlord" };
  await User.updateOne({ _id: user._id }, update);
  return { mode, home: MODE_HOME[mode] };
});
