import { randomInt } from "node:crypto";
import { z } from "zod";
import { fail, handler, parseBody } from "@/lib/api";
import { normalizePhone } from "@/lib/format";
import { Otp } from "@/lib/models";
import { hashOtp } from "@/lib/otp";
import { rateLimit, requestIp } from "@/lib/rate-limit";
import { isSmsDevMode, sendSms } from "@/lib/sms";

const Body = z.object({ phone: z.string().min(10).max(20) });

export const POST = handler(async (req) => {
  const { phone: raw } = await parseBody(req, Body);
  const phone = normalizePhone(raw);
  if (!phone) fail(400, "Enter a valid Bangladeshi mobile number, e.g. 01712-345678.");

  // The per-number limit below does not stop one client cycling through numbers and running up the SMS bill.
  await rateLimit(`otp:${requestIp(req)}`, 20, 3600);

  const recent = await Otp.countDocuments({ phone, createdAt: { $gt: new Date(Date.now() - 3_600_000) } });
  // Rate limit applies in production only, so testing locally never gets locked out.
  if (process.env.NODE_ENV === "production" && recent >= 5) fail(429, "Too many codes requested. Please try again in an hour.");

  const code = String(randomInt(100000, 1000000));
  await Otp.create({ phone, codeHash: hashOtp(phone!, code), expiresAt: new Date(Date.now() + 5 * 60_000) });
  await sendSms(phone!, `Your ToLet Dhaka code is ${code}. It expires in 5 minutes. Do not share it.`);

  return { ok: true, phone, ...(isSmsDevMode() && process.env.NODE_ENV !== "production" ? { devCode: code } : {}) };
});
