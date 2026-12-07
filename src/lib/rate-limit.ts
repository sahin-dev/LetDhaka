import "server-only";
import { fail } from "./api";
import { RateLimit } from "./models";

/**
 * Allows `limit` hits of `cost` per window for a key, then answers 429.
 * Enforced in production only, so local testing never gets locked out.
 */
export async function rateLimit(key: string, limit: number, windowSeconds: number, cost = 1) {
  if (process.env.NODE_ENV !== "production") return;
  const window = Math.floor(Date.now() / (windowSeconds * 1000));
  const filter = { key: `${key}:${window}` };
  const update = { $inc: { count: cost }, $setOnInsert: { expiresAt: new Date((window + 1) * windowSeconds * 1000) } };
  const options = { upsert: true, returnDocument: "after" as const };
  // Two first hits can race on the unique key; the second try then finds the record.
  const hit = await RateLimit.findOneAndUpdate(filter, update, options).catch(() => RateLimit.findOneAndUpdate(filter, update, options));
  if (hit!.count > limit) fail(429, "Too many requests. Please wait a while and try again.");
}

/** The caller's address as reported by the reverse proxy. Only trustworthy behind a proxy that sets it. */
export const requestIp = (req: Request) =>
  req.headers.get("x-real-ip")?.trim() || req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
