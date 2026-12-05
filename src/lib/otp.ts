import "server-only";
import { createHash } from "node:crypto";

export const hashOtp = (phone: string, code: string) =>
  createHash("sha256").update(`${phone}:${code}:${process.env.SESSION_SECRET ?? "dev"}`).digest("hex");
