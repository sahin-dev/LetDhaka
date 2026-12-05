import "server-only";
import { assertId, assertMode, fail } from "./api";
import { Agreement, type UserDoc } from "./models";

/** Loads an agreement the user is a party to, acting from the matching account. */
export async function loadAgreementFor(id: string, user: UserDoc) {
  const a = await Agreement.findById(assertId(id));
  if (!a) fail(404, "Agreement not found.");
  const role: "landlord" | "tenant" | null = String(a!.landlord) === String(user._id) ? "landlord" : a!.tenant && String(a!.tenant) === String(user._id) ? "tenant" : null;
  if (!role) fail(404, "Agreement not found.");
  // A draft belongs to the owner until it is sent.
  if (role === "tenant" && a!.status === "draft") fail(404, "Agreement not found.");
  // Each side acts from its own account.
  assertMode(user, role!);
  return { a: a!, role: role! };
}

export function clientIp(req: Request) {
  return (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || req.headers.get("x-real-ip") || "";
}
