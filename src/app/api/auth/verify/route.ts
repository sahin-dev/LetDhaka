import { z } from "zod";
import { fail, handler, parseBody } from "@/lib/api";
import { adminPhones, createSession } from "@/lib/auth";
import { normalizePhone } from "@/lib/format";
import { User } from "@/lib/models";
import { consumeOtp } from "@/lib/otp";

const Body = z.object({ phone: z.string(), code: z.string().regex(/^\d{6}$/, "Enter the 6-digit code") });

export const POST = handler(async (req) => {
  const body = await parseBody(req, Body);
  const phone = normalizePhone(body.phone);
  if (!phone) fail(400, "Invalid phone number.");

  await consumeOtp(phone!, { $in: ["login", null] }, body.code);

  let user = await User.findOne({ phone });
  const isNew = !user;
  if (!user) user = await User.create({ phone, roles: ["tenant"] });
  if (user.status === "suspended") fail(403, "This account is suspended. Contact support.");
  if (adminPhones().includes(phone!) && !user.roles.includes("admin")) {
    user.roles.push("admin");
  }
  user.lastSeenAt = new Date();
  user.phoneVerifiedAt ??= new Date();
  await user.save();

  await createSession(String(user._id));
  return { ok: true, isNew, needsName: !user.name };
});
