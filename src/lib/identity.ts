import "server-only";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

/**
 * National ID numbers are stored encrypted (AES-256-GCM). Only the last four digits are kept in clear,
 * for display. Admins decrypt the full number while reviewing a submission.
 */
function key() {
  const secret = process.env.IDENTITY_SECRET || process.env.SESSION_SECRET;
  if (!secret && process.env.NODE_ENV === "production") throw new Error("IDENTITY_SECRET or SESSION_SECRET must be set in production");
  return createHash("sha256").update(`identity:${secret ?? "dev-only-insecure-secret-change-me-0123456789"}`).digest();
}

export function encryptNid(nid: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  const data = Buffer.concat([cipher.update(nid, "utf8"), cipher.final()]);
  return [iv, cipher.getAuthTag(), data].map((b) => b.toString("base64url")).join(".");
}

export function decryptNid(blob: string) {
  try {
    const [iv, tag, data] = blob.split(".").map((s) => Buffer.from(s, "base64url"));
    const decipher = createDecipheriv("aes-256-gcm", key(), iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8");
  } catch {
    return null;
  }
}

/** Bangladeshi NIDs are 10 digits (smart card) or 13/17 digits (older paper cards). */
export function isValidNid(nid: string) {
  return /^(\d{10}|\d{13}|\d{17})$/.test(nid);
}

/** Encrypts any JSON value with the same key, for forms that are personal data as a whole. */
export function sealJson(value: unknown) {
  return encryptNid(JSON.stringify(value));
}

export function openJson<T>(blob: string | null | undefined): T | null {
  if (!blob) return null;
  const text = decryptNid(blob);
  if (!text) return null;
  try {
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}
