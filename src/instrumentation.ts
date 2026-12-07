import type { Instrumentation } from "next";

/** Runs once when the server starts: a misconfigured production server should say so at once, not on the first login. */
export function register() {
  if (process.env.NODE_ENV !== "production" || process.env.NEXT_RUNTIME !== "nodejs") return;
  const missing = (names: string[]) => names.filter((n) => !process.env[n]);

  const required = missing(["MONGODB_URI", "SESSION_SECRET"]);
  if (required.length) throw new Error(`Missing required environment variables: ${required.join(", ")}`);

  const advised = missing(["SMS_PROVIDER_URL", "NEXT_PUBLIC_SITE_URL", "SUPPORT_CONTACT", "ADMIN_PHONES", "IDENTITY_SECRET", "AGREEMENT_SEAL_SECRET"]);
  if (advised.length) console.warn(`[config] not set: ${advised.join(", ")}. See .env.example.`);
  if (process.env.SESSION_SECRET!.length < 32) console.warn("[config] SESSION_SECRET should be at least 32 random characters.");
}

/** One structured line per server error, ready for a log collector. The query string is left out: it can hold personal data. */
export const onRequestError: Instrumentation.onRequestError = (error, request, context) => {
  console.error(
    JSON.stringify({
      level: "error",
      message: error instanceof Error ? error.message : String(error),
      digest: (error as { digest?: string }).digest,
      method: request.method,
      path: request.path.split("?")[0],
      route: context.routePath,
    }),
  );
};
