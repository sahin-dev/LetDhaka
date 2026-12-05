import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { SignJWT, jwtVerify } from "jose";
import { cache } from "react";
import { MODE_HOME, modeOf, switchHref, type AccountMode, type MemberMode } from "./account-mode";
import { connectDB } from "./db";
import { User, type UserDoc } from "./models";

const COOKIE = "tolet_session";
const MAX_AGE = 60 * 60 * 24 * 30; // 30 days

function secret() {
  const s = process.env.SESSION_SECRET;
  if (!s && process.env.NODE_ENV === "production") throw new Error("SESSION_SECRET must be set in production");
  return new TextEncoder().encode(s ?? "dev-only-insecure-secret-change-me-0123456789");
}

export async function createSession(userId: string) {
  const token = await new SignJWT({ sub: userId })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${MAX_AGE}s`)
    .sign(secret());
  (await cookies()).set(COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: MAX_AGE,
  });
}

export async function destroySession() {
  (await cookies()).delete(COOKIE);
}

async function readUserId(): Promise<string | null> {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret());
    return typeof payload.sub === "string" ? payload.sub : null;
  } catch {
    return null;
  }
}

/** The signed-in user, or null. Deduplicated per request. */
export const getCurrentUser = cache(async (): Promise<UserDoc | null> => {
  const id = await readUserId();
  if (!id) return null;
  await connectDB();
  const user = await User.findById(id).lean<UserDoc>();
  if (!user || user.status === "suspended") return null;
  return user;
});

/** For pages: redirects to login when signed out. */
export async function requireUser(next?: string) {
  const user = await getCurrentUser();
  if (!user) redirect(`/login${next ? `?next=${encodeURIComponent(next)}` : ""}`);
  return user;
}

export async function requireAdmin() {
  return requireMode("admin", "/admin");
}

export function isAdmin(user: Pick<UserDoc, "roles"> | null) {
  return !!user?.roles.includes("admin");
}

/**
 * For pages that belong to one account. A person in their other account is offered a switch;
 * admins go back to their console; non-admins never reach admin pages.
 */
export async function requireMode(mode: AccountMode, next: string) {
  const user = await requireUser(next);
  sendToAccount(modeOf(user)!, mode, next);
  return user;
}

/** For pages both tenant and owner accounts have (messages, viewings, profile). Admins have none of them. */
export async function requireMember(next: string) {
  const user = await requireUser(next);
  const mode = modeOf(user)!;
  if (mode === "admin") redirect(MODE_HOME.admin);
  return { user, mode: mode as MemberMode };
}

/**
 * For a record the user is a party to (a chat, agreement, tenancy): `side` is the user's side of it.
 * Opening it from the other account offers the switch instead of mixing the two.
 */
export function requireSide(user: UserDoc, side: MemberMode, next: string) {
  sendToAccount(modeOf(user)!, side, next);
}

/** For public renter pages (home, search): owners are offered the switch and admins go to their console. Guests pass. */
export async function publicRenterPage(next: string) {
  const user = await getCurrentUser();
  if (user) sendToAccount(modeOf(user)!, "tenant", next);
  return user;
}

function sendToAccount(current: AccountMode, wanted: AccountMode, next: string) {
  if (current === wanted) return;
  if (current === "admin" || wanted === "admin") redirect(MODE_HOME[current]);
  redirect(switchHref(wanted as MemberMode, next));
}

export function adminPhones() {
  return (process.env.ADMIN_PHONES ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}
