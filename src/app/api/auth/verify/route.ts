import { timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { fail, handler, parseBody } from "@/lib/api";
import { adminPhones, createSession } from "@/lib/auth";
import { normalizePhone } from "@/lib/format";
import { Otp, User } from "@/lib/models";
import { hashOtp } from "@/lib/otp";

const Body = z.object({ phone: z.string(), code: z.string().regex(/^\d{6}$/, "Enter the 6-digit code") });

export const POST = handler(async (req) => {
  const body = await parseBody(req, Body);
  const phone = normalizePhone(body.phone);
  if (!phone) fail(400, "Invalid phone number.");

  const otp = await Otp.findOne({ phone, purpose: { $in: ["login", null] }, usedAt: null, expiresAt: { $gt: new Date() } }).sort({ createdAt: -1 });
  if (!otp) fail(400, "This code has expired. Request a new one.");
  if (otp!.attempts >= 5) fail(429, "Too many wrong attempts. Request a new code.");

  const expected = Buffer.from(otp!.codeHash, "hex");
  const actual = Buffer.from(hashOtp(phone!, body.code), "hex");
  if (!timingSafeEqual(expected, actual)) {
    otp!.attempts += 1;
    await otp!.save();
    fail(400, "That code is not correct.");
  }
  otp!.usedAt = new Date();
  await otp!.save();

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
