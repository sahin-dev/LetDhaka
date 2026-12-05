import "server-only";
import { NextResponse } from "next/server";
import { isValidObjectId } from "mongoose";
import type { ZodType } from "zod";
import { connectDB } from "./db";
import { MODE_LABEL, modeOf, type AccountMode } from "./account-mode";
import { getCurrentUser } from "./auth";
import type { UserDoc } from "./models";

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export const fail = (status: number, message: string) => {
  throw new HttpError(status, message);
};

/**
 * Blocks cross-site form posts and fetches that ride on the session cookie (CSRF).
 * Browsers send Origin on every non-GET request; it must match the host serving the app.
 */
function sameOrigin(req: Request) {
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return true;
  const origin = req.headers.get("origin");
  if (!origin) return true; // non-browser clients (curl, server-to-server) carry no cookie by default
  try {
    const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
    const allowed = (process.env.ALLOWED_ORIGINS ?? "").split(",").map((s) => s.trim()).filter(Boolean);
    return new URL(origin).host === host || allowed.includes(origin);
  } catch {
    return false;
  }
}

/** Wraps a route handler: checks origin, connects DB, maps errors to JSON responses. */
export function handler<C>(fn: (req: Request, ctx: C) => Promise<Response | object>) {
  return async (req: Request, ctx: C) => {
    if (!sameOrigin(req)) return NextResponse.json({ error: "Request blocked." }, { status: 403 });
    try {
      await connectDB();
      const result = await fn(req, ctx);
      return result instanceof Response ? result : NextResponse.json(result);
    } catch (err) {
      if (err instanceof HttpError) return NextResponse.json({ error: err.message }, { status: err.status });
      console.error(err);
      return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 });
    }
  };
}

export async function authed(): Promise<UserDoc> {
  const user = await getCurrentUser();
  if (!user) fail(401, "Please log in to continue.");
  return user!;
}

/**
 * The signed-in user, working in the given account. Each account only reaches its own features:
 * an owner-account request to a tenant feature (or the reverse) is refused, and admin accounts reach only admin APIs.
 */
export async function authedAs(mode: AccountMode): Promise<UserDoc> {
  const user = await authed();
  assertMode(user, mode);
  return user;
}

/** Any tenant or owner account (profile, uploads). Admin accounts are refused. */
export async function authedMember(): Promise<UserDoc> {
  const user = await authed();
  if (modeOf(user) === "admin") fail(403, "Admin accounts can only use the admin console.");
  return user;
}

/** Refuses unless the user is working in `mode`; use after finding the user's side of a record. */
export function assertMode(user: UserDoc, mode: AccountMode) {
  const current = modeOf(user);
  if (current === mode) return;
  if (current === "admin") fail(403, "Admin accounts can only use the admin console.");
  if (mode === "admin") fail(403, "Admins only.");
  fail(403, `This is part of your ${MODE_LABEL[mode].toLowerCase()} account. Switch to it from the account menu to continue.`);
}

export async function parseBody<T>(req: Request, schema: ZodType<T>): Promise<T> {
  let json: unknown;
  try {
    json = await req.json();
  } catch {
    fail(400, "Invalid request body.");
  }
  const result = schema.safeParse(json);
  if (!result.success) {
    const issue = result.error.issues[0];
    fail(400, issue ? `${issue.path.join(".") || "input"}: ${issue.message}` : "Invalid input.");
  }
  return result.data!;
}

export function assertId(id: string) {
  if (!isValidObjectId(id)) fail(404, "Not found.");
  return id;
}
