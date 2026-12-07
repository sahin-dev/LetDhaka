import "server-only";
import { assertId, assertMode, fail } from "./api";
import { Settlement, type UserDoc } from "./models";
import { settlementRole } from "./settlements";

/** Loads a settlement the person is part of, acting from the matching account. */
export async function loadSettlementFor(id: string, user: UserDoc) {
  const s = await Settlement.findById(assertId(id));
  if (!s) fail(404, "Charge not found.");
  const role = settlementRole(s!, user._id);
  if (!role) fail(404, "Charge not found.");
  assertMode(user, role!);
  return { s: s!, role: role! };
}
