import "server-only";
import { assertId, assertMode, authed, fail } from "./api";
import { modeOf } from "./account-mode";
import { Listing, type UserDoc } from "./models";
import { isManager, managerMode, sameId } from "./roles-on-record";

/** For listing management APIs: a signed-in person working in an account that manages listings. */
export async function authedLister(): Promise<UserDoc> {
  const user = await authed();
  if (modeOf(user) !== "agent") assertMode(user, "landlord");
  return user;
}

/** Loads a listing the person handles, acting from the matching account. */
export async function loadManagedListing(id: string, user: UserDoc) {
  const listing = await Listing.findById(assertId(id));
  if (!listing) fail(404, "Listing not found.");
  const l = listing!;
  if (!isManager(l, user._id)) {
    fail(403, l.agent && sameId(l.owner, user._id) ? "An agent manages this home. End the arrangement to manage it yourself." : "Not your listing.");
  }
  assertMode(user, managerMode(l));
  return l;
}
