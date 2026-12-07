import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";
import { fail } from "./api";
import { Otp } from "./models";

export const hashOtp = (phone: string, code: string) =>
  createHash("sha256").update(`${phone}:${code}:${process.env.SESSION_SECRET ?? "dev"}`).digest("hex");

const MAX_ATTEMPTS = 5;

/**
 * Checks the newest live code and uses it up. Each try is counted before the comparison,
 * in one database operation, so parallel guesses cannot get past the attempt limit.
 */
export async function consumeOtp(phone: string, purpose: string | { $in: (string | null)[] }, code: string) {
  const latest = await Otp.findOne({ phone, purpose, usedAt: null, expiresAt: { $gt: new Date() } }).sort({ createdAt: -1 }).select("_id");
  if (!latest) fail(400, "This code has expired. Request a new one.");
  const otp = await Otp.findOneAndUpdate({ _id: latest!._id, usedAt: null, attempts: { $lt: MAX_ATTEMPTS } }, { $inc: { attempts: 1 } }, { returnDocument: "after" });
  if (!otp) fail(429, "Too many wrong attempts. Request a new code.");
  if (!timingSafeEqual(Buffer.from(otp!.codeHash, "hex"), Buffer.from(hashOtp(phone, code), "hex"))) fail(400, "That code is not correct.");
  const used = await Otp.updateOne({ _id: otp!._id, usedAt: null }, { usedAt: new Date() });
  if (!used.modifiedCount) fail(400, "This code was already used. Request a new one.");
}
