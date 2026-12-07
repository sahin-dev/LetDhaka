import "server-only";
import { fail } from "./api";

/**
 * SMS gateway adapter. In development (no SMS_PROVIDER_URL) the message is only logged,
 * and the login screen shows the OTP so the app can be tried without an SMS account.
 * To go live, point SMS_PROVIDER_URL / SMS_API_KEY at a BTRC-registered gateway
 * (e.g. SSL Wireless, Alpha SMS) and adapt the request body below to its API.
 */
export async function sendSms(to: string, text: string) {
  const url = process.env.SMS_PROVIDER_URL;
  if (!url) {
    // Never pretend a code was sent in production. SMS_LOG_ONLY=true is for staging, where you read it from the logs.
    if (process.env.NODE_ENV === "production" && process.env.SMS_LOG_ONLY !== "true") fail(503, "Text messages are not available right now. Please try again later.");
    console.log(`[sms:dev] to ${to}: ${text}`);
    return { delivered: false, dev: true };
  }
  const res = await fetch(url, {
    method: "POST",
    signal: AbortSignal.timeout(10_000),
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env.SMS_API_KEY ?? ""}` },
    body: JSON.stringify({ to, message: text, sender_id: process.env.SMS_SENDER_ID ?? "ToLetDhaka" }),
  });
  if (!res.ok) throw new Error(`SMS gateway returned ${res.status}`);
  return { delivered: true, dev: false };
}

export const isSmsDevMode = () => !process.env.SMS_PROVIDER_URL;
