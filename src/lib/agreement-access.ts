import "server-only";
import { assertId, assertMode, fail } from "./api";
import { Agreement, type UserDoc } from "./models";
import { agreementRole, managesAgreement } from "./roles-on-record";

/** Loads an agreement the user is part of, acting from the matching account. */
export async function loadAgreementFor(id: string, user: UserDoc) {
  const a = await Agreement.findById(assertId(id));
  if (!a) fail(404, "Agreement not found.");
  const role = agreementRole(a!, user._id);
  if (!role) fail(404, "Agreement not found.");
  const manages = managesAgreement(a!, role!);
  // A draft belongs to whoever is preparing it until it is sent.
  if (!manages && a!.status === "draft") fail(404, "Agreement not found.");
  // Each side acts from its own account.
  assertMode(user, role!);
  return { a: a!, role: role!, manages };
}

export function clientIp(req: Request) {
  return (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || req.headers.get("x-real-ip") || "";
}
