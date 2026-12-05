import "server-only";

/**
 * Payment adapter for ToLet Plus.
 *
 * - "demo": development only (or ALLOW_DEMO_PAYMENTS=true). Checkout succeeds at once, no money moves.
 * - "live": PAYMENT_PROVIDER is set. Wire the provider's hosted checkout here
 *   (e.g. SSLCommerz or bKash Tokenized Checkout): create a session, redirect the user,
 *   and call `grantPlan` from the provider's IPN/callback after validating the transaction server-side.
 * - "off": production without a provider. Checkout is refused instead of granting free access.
 */
export function paymentMode(): "demo" | "live" | "off" {
  if (process.env.PAYMENT_PROVIDER) return "live";
  if (process.env.NODE_ENV !== "production" || process.env.ALLOW_DEMO_PAYMENTS === "true") return "demo";
  return "off";
}
