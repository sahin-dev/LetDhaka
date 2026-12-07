// End-to-end check of the admin console: access, queues, moderation rules, suspension, audit log.
// Usage: node tests/e2e/admin.mjs   (dev server on :3000, local MongoDB on :27027)   (needs the dev server on :3000 and the local MongoDB on :27027)
import { createCipheriv, createHash, randomBytes } from "node:crypto";
import { createRequire } from "node:module";
import path from "node:path";

const project = process.argv[2] ?? process.cwd();
const require = createRequire(path.join(project, "package.json"));
const mongoose = require("mongoose");
const { SignJWT } = require("jose");
require("@next/env").loadEnvConfig(project, true);
const SECRET = process.env.SESSION_SECRET ?? "dev-only-insecure-secret-change-me-0123456789";
const secret = new TextEncoder().encode(SECRET);
const sessionFor = async (id) =>
  `tolet_session=${await new SignJWT({ sub: String(id) }).setProtectedHeader({ alg: "HS256" }).setIssuedAt().setExpirationTime("1h").sign(secret)}`;
const B = process.env.E2E_BASE || "http://localhost:3000";
let failures = 0;
const ok = (cond, msg, extra) => {
  console.log(`${cond ? "PASS" : "FAIL"}  ${msg}${!cond && extra !== undefined ? `  → ${JSON.stringify(extra).slice(0, 300)}` : ""}`);
  if (!cond) failures++;
};
async function api(cookie, method, url, body) {
  const res = await fetch(B + url, {
    method,
    headers: { "content-type": "application/json", origin: B, ...(cookie ? { cookie } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
    redirect: "manual",
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {}
  return { status: res.status, json, text: text.replace(/<!-- -->/g, ""), location: res.headers.get("location") ?? "" };
}
const page = (cookie, url) => api(cookie, "GET", url);
const post = (cookie, url, body) => api(cookie, "POST", url, body);
const goesTo = (r, prefix) => [307, 308, 303].includes(r.status) && decodeURIComponent(r.location).replace(B, "").startsWith(prefix);
const encryptNid = (nid) => {
  const key = createHash("sha256").update(`identity:${process.env.IDENTITY_SECRET || SECRET}`).digest();
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key, iv);
  const data = Buffer.concat([c.update(nid, "utf8"), c.final()]);
  return [iv, c.getAuthTag(), data].map((b) => b.toString("base64url")).join(".");
};

await mongoose.connect("mongodb://127.0.0.1:27027/tolet");
const col = (n) => mongoose.connection.db.collection(n);
const stamp = String(Date.now()).slice(-7);
const created = { users: [], listings: [], conversations: [], messages: [], reports: [], viewings: [], reviews: [] };
const mk = async (phone, name, roles, activeRole, extra = {}) => {
  const id = (
    await col("users").insertOne({ phone, name, roles, activeRole, status: "active", favourites: [], phoneReveals: [], phoneVerifiedAt: new Date(), identity: { status: "none", documents: [] }, createdAt: new Date(), updatedAt: new Date(), ...extra })
  ).insertedId;
  created.users.push(id);
  return id;
};
const ownerId = await mk(`+88015${stamp}4`, "Admin Test Owner", ["tenant", "landlord"], "landlord");
const tenantId = await mk(`+88016${stamp}4`, "Admin Test Tenant", ["tenant"], "tenant");
const tenant2Id = await mk(`+88016${stamp}5`, "Second Reporter", ["tenant"], "tenant");
const adminId = await mk(`+88017${stamp}4`, "Test Admin", ["admin"], undefined);
const admin2Id = await mk(`+88017${stamp}5`, "Other Admin", ["admin"], undefined);
const idUser = await mk(`+88019${stamp}4`, "Nasrin Akter", ["tenant"], "tenant", {
  identity: { status: "pending", fullName: "Nasreen Akter", dateOfBirth: "1994-03-02", nidLast4: "7781", nidEncrypted: encryptNid("1990123457781"), documents: [], submittedAt: new Date(Date.now() - 50 * 3_600_000) },
});
const [O, T, T2, A, ID] = await Promise.all([ownerId, tenantId, tenant2Id, adminId, idUser].map(sessionFor));
const user = (id) => col("users").findOne({ _id: id });
const listing = (id) => col("listings").findOne({ _id: id });
const audit = (q) => col("adminactions").find(q).sort({ createdAt: -1 }).toArray();

const src = await col("listings").findOne({ status: "live", agent: null, "images.2": { $exists: true } });
const { _id: _x, ...clone } = src;
const mkListing = async (status, title, extra = {}) => {
  const id = (await col("listings").insertOne({ ...clone, owner: ownerId, title: `${title} ${stamp}`, status, moderation: { flags: status === "pending" ? ["price_outlier"] : [], note: "", reviewedBy: null, reviewedAt: null, hold: null }, createdAt: new Date(Date.now() - 5 * 3_600_000), updatedAt: new Date(), ...extra })).insertedId;
  created.listings.push(id);
  return id;
};
const listingInput = (l) => ({
  title: l.title,
  description: l.description,
  type: l.type,
  area: l.area,
  buildingName: l.buildingName ?? "",
  landmark: l.landmark ?? "",
  houseNo: l.houseNo ?? "",
  road: l.road ?? "",
  block: l.block ?? "",
  lat: l.location.coordinates[1],
  lng: l.location.coordinates[0],
  bedrooms: l.bedrooms,
  bathrooms: l.bathrooms,
  balconies: l.balconies,
  sizeSqft: l.sizeSqft,
  floor: l.floor,
  totalFloors: l.totalFloors,
  furnishing: l.furnishing,
  rent: l.rent,
  advanceMonths: l.advanceMonths,
  serviceCharge: l.serviceCharge,
  utilityEstimate: l.utilityEstimate,
  gas: l.gas,
  electricity: l.electricity,
  negotiable: l.negotiable,
  availableFrom: new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10),
  minStayMonths: l.minStayMonths,
  eligibility: l.eligibility,
  petsAllowed: l.petsAllowed,
  facilities: l.facilities,
  images: l.images.map((i) => ({ url: i.url, hash: "" })),
  allowCall: true,
  callFrom: "09:00",
  callTo: "21:00",
});

try {
  /* ---- access ---- */
  for (const [who, c, home] of [
    ["owner", O, "/dashboard"],
    ["tenant", T, "/"],
  ]) {
    for (const url of ["/admin", "/admin/users", "/admin/activity", `/admin/users/${tenantId}`]) {
      ok(goesTo(await page(c, url), home), `${who} account: ${url} is closed (back to ${home})`);
    }
  }
  ok(goesTo(await page(null, "/admin/review"), "/login"), "signed out: admin pages ask to log in");
  for (const [url, body] of [
    [`/api/admin/listings/${src._id}`, { action: "approve" }],
    [`/api/admin/listings/${src._id}/reports`, { action: "dismiss" }],
    [`/api/admin/identity/${idUser}`, { action: "approve" }],
    [`/api/admin/identity/${idUser}/reveal`, undefined],
    [`/api/admin/users/${tenantId}`, { action: "suspend", note: "test" }],
    [`/api/admin/reviews/${src._id}`, { action: "hide", note: "test" }],
    [`/api/admin/messages/${src._id}`, { action: "clear" }],
  ]) {
    const r = await post(O, url, body);
    ok(r.status === 403, `owner cannot call ${url.replace(/[a-f0-9]{24}/g, ":id")}`, r);
  }
  ok((await post(null, `/api/admin/users/${tenantId}`, { action: "suspend", note: "x" })).status === 401, "signed out: admin API answers 401");
  const xsite = await fetch(`${B}/api/admin/users/${tenantId}`, { method: "POST", headers: { "content-type": "application/json", origin: "https://evil.example", cookie: A }, body: JSON.stringify({ action: "suspend", note: "csrf" }) });
  ok(xsite.status === 403 && (await user(tenantId)).status === "active", "cross-site POST with an admin cookie is blocked");

  /* ---- pages render for admins ---- */
  for (const url of [
    "/admin",
    "/admin/review",
    "/admin/reports",
    "/admin/identity",
    "/admin/messages",
    "/admin/listings",
    "/admin/listings?status=held&q=test",
    `/admin/listings?q=${encodeURIComponent("01" + `5${stamp}4`)}`,
    "/admin/users",
    "/admin/users?role=landlord&status=active",
    `/admin/users?q=${stamp}`,
    `/admin/users/${ownerId}`,
    `/admin/users/${adminId}`,
    "/admin/reviews?rating=low",
    "/admin/activity",
    "/admin/review?page=99",
  ]) {
    const r = await page(A, url);
    ok(r.status === 200 && !/Something went wrong|Application error/.test(r.text), `admin page ${url} renders`, r.status);
  }
  // Streamed under the console's loading screen, so the status is 200 with the not-found page (and noindex).
  const missing = await page(A, "/admin/users/000000000000000000000000");
  ok(missing.text.includes("This page has moved out") && missing.text.includes("noindex"), "unknown member id shows the not-found page");
  const usersPage = await page(A, `/admin/users?q=${stamp}`);
  ok(usersPage.text.includes("Admin Test Owner") && usersPage.text.includes("Second Reporter"), "user search by phone digits finds members");
  const byName = await page(A, `/admin/users?q=${encodeURIComponent("Admin Test")}`);
  ok(byName.text.includes("Admin Test Tenant") && !byName.text.includes("Second Reporter"), "user search by name");
  const regexy = await page(A, `/admin/users?q=${encodeURIComponent("(.*")}`);
  ok(regexy.status === 200, "search text with regex characters is escaped");

  /* ---- review queue ---- */
  const pend = await mkListing("pending", "Pending review");
  const qPage = await page(A, "/admin/review");
  ok(qPage.text.includes(`Pending review ${stamp}`) && qPage.text.includes("Waiting 5 h") && qPage.text.includes("past target"), "review queue shows the listing with its age past the 4-hour target");
  ok((await page(A, "/admin")).text.includes("past the 4-hour target"), "overview flags the overdue review queue");
  let r = await post(A, `/api/admin/listings/${pend}`, { action: "reject" });
  ok(r.status === 400, "reject needs a reason", r);
  r = await post(A, `/api/admin/listings/${pend}`, { action: "reject", note: "Photos are not of this property" });
  let l = await listing(pend);
  ok(r.status === 200 && l.status === "rejected" && l.moderation.hold === "admin", "reject: listing rejected and held", l?.moderation);
  r = await post(A, `/api/admin/listings/${pend}`, { action: "approve" });
  ok(r.status === 409, "approving a listing another admin already rejected is refused (409)", r);
  r = await post(O, `/api/listings/${pend}/status`, { action: "resume" });
  ok(r.status >= 400 && (await listing(pend)).status === "rejected", "owner cannot resume a rejected listing", r);
  r = await api(O, "PATCH", `/api/listings/${pend}`, listingInput(await listing(pend)));
  l = await listing(pend);
  ok(r.status === 200 && l.status === "pending" && l.moderation.flags.includes("resubmitted"), "owner edit of a rejected listing goes back to review, not live", { status: r.status, body: r.json, l: l?.status, flags: l?.moderation?.flags });
  r = await post(A, `/api/admin/listings/${pend}`, { action: "approve" });
  l = await listing(pend);
  ok(r.status === 200 && l.status === "live" && l.moderation.hold === null && l.expiresAt > new Date(), "approve: live, hold lifted, expiry set");
  const notes = await col("notifications").find({ user: ownerId, kind: { $in: ["listing_approved", "listing_rejected"] } }).toArray();
  ok(notes.length === 2 && notes.every((n) => n.audience === "landlord"), "owner told about both decisions in the owner account");

  /* ---- pause, take down, reinstate ---- */
  r = await post(A, `/api/admin/listings/${pend}`, { action: "pause", note: "Details need checking" });
  ok(r.status === 200 && (await listing(pend)).status === "paused", "admin pauses a live listing");
  r = await post(O, `/api/listings/${pend}/status`, { action: "resume" });
  ok(r.status === 403 && (await listing(pend)).status === "paused", "owner cannot resume a listing ToLet Dhaka paused", r);
  const dash = await page(O, "/dashboard");
  ok(dash.text.includes("Paused by ToLet Dhaka: Details need checking"), "owner dashboard explains the hold");
  r = await post(A, `/api/admin/listings/${pend}`, { action: "reinstate" });
  ok(r.status === 200 && (await listing(pend)).status === "live", "admin reinstates the held listing");
  r = await post(A, `/api/admin/listings/${pend}`, { action: "reinstate" });
  ok(r.status === 409, "reinstating a live listing is refused", r);
  r = await post(A, `/api/admin/listings/${pend}`, { action: "takedown", note: "Fake listing" });
  ok(r.status === 200 && (await listing(pend)).status === "rejected", "take down a live listing");
  const selfPaused = await mkListing("paused", "Owner paused");
  r = await post(A, `/api/admin/listings/${selfPaused}`, { action: "reinstate" });
  ok(r.status === 409, "an owner's own paused listing cannot be 'reinstated' by an admin", r);
  r = await post(O, `/api/listings/${selfPaused}/status`, { action: "resume" });
  ok(r.status === 200, "owner can still resume a listing they paused themselves", r);

  /* ---- reports, grouped by listing ---- */
  const reported = await mkListing("live", "Reported listing");
  for (const [rep, reason] of [
    [tenantId, "scam"],
    [tenant2Id, "fake_photos"],
  ]) {
    created.reports.push((await col("reports").insertOne({ listing: reported, reporter: rep, reason, details: "test", status: "open", resolution: "", createdAt: new Date(Date.now() - 5 * 3_600_000), updatedAt: new Date() })).insertedId);
  }
  const rPage = await page(A, "/admin/reports");
  const at = rPage.text.indexOf(`Reported listing ${stamp}`);
  ok(at > 0 && rPage.text.includes("2 reports"), "reports page groups both reports under the listing");
  ok(rPage.text.indexOf(`Reported listing ${stamp}`) < rPage.text.indexOf("Called the owner"), "a listing with a scam report is listed before plain reports");
  r = await post(A, `/api/admin/listings/${reported}/reports`, { action: "pause", note: "" });
  l = await listing(reported);
  const reps = await col("reports").find({ listing: reported }).toArray();
  ok(r.status === 200 && r.json.closed === 2 && l.status === "paused" && l.moderation.hold === "admin", "one decision pauses the listing and closes both reports", r.json);
  ok(reps.every((x) => x.status === "actioned" && String(x.reviewedBy) === String(adminId)), "reports record who decided");
  const outcomes = await col("notifications").find({ kind: "report_outcome", user: { $in: [tenantId, tenant2Id] } }).toArray();
  ok(outcomes.length === 2 && outcomes.every((n) => n.audience === "tenant"), "each reporter hears the outcome once");
  r = await post(A, `/api/admin/listings/${reported}/reports`, { action: "dismiss" });
  ok(r.status === 409, "deciding the same reports twice is refused", r);

  /* ---- National ID ---- */
  const idPage = await page(A, "/admin/identity");
  ok(idPage.text.includes("Nasreen Akter") && idPage.text.includes("7781") && !idPage.text.includes("1990123457781"), "ID page shows the last 4 digits, never the full number");
  ok(idPage.text.includes("account name differs"), "ID page warns when the account name differs from the card");
  ok((await api(A, "GET", `/api/admin/identity/${idUser}/reveal`)).status === 405, "reveal cannot be triggered by a GET (image tag, link)");
  r = await post(A, `/api/admin/identity/${idUser}/reveal`);
  ok(r.status === 200 && r.json.nid === "1990123457781", "admin reveals the NID number", r);
  ok((await audit({ action: "identity.reveal", target: idUser })).length === 1, "each reveal is written to the audit log");
  r = await post(A, `/api/admin/identity/${idUser}`, { action: "reject", note: "x" });
  ok(r.status === 400, "rejecting an ID needs a reason", r);
  r = await post(A, `/api/admin/identity/${idUser}`, { action: "approve" });
  ok(r.status === 200 && (await user(idUser)).identity.status === "verified", "verify ID");
  r = await post(A, `/api/admin/identity/${idUser}/reveal`);
  ok(r.status === 409, "number can no longer be revealed after review", r);

  /* ---- suspension ---- */
  const live = await mkListing("live", "Suspect live");
  const convo = (await col("conversations").insertOne({ listing: live, tenant: tenantId, landlord: ownerId, status: "new", lastMessage: "", lastMessageAt: new Date(), unreadTenant: 0, unreadLandlord: 0, createdAt: new Date(), updatedAt: new Date() })).insertedId;
  created.conversations.push(convo);
  const vStart = new Date(Date.now() + 2 * 86_400_000);
  const viewing = (await col("viewings").insertOne({ listing: live, tenant: tenantId, landlord: ownerId, conversation: convo, startsAt: vStart, endsAt: new Date(vStart.getTime() + 1_800_000), status: "confirmed", proposedBy: "tenant", note: "", reply: "", cancelledBy: null, createdAt: new Date(), updatedAt: new Date() })).insertedId;
  created.viewings.push(viewing);
  const flaggedMsg = (await col("messages").insertOne({ conversation: convo, sender: ownerId, body: "Send the booking fee by bKash first please", flagged: true, kind: "text", createdAt: new Date(Date.now() - 30 * 3_600_000), updatedAt: new Date() })).insertedId;
  const flaggedMsg2 = (await col("messages").insertOne({ conversation: convo, sender: ownerId, body: "Token money needed today", flagged: true, kind: "text", createdAt: new Date(), updatedAt: new Date() })).insertedId;
  created.messages.push(flaggedMsg, flaggedMsg2);
  const mPage = await page(A, "/admin/messages");
  ok(mPage.text.includes("booking fee</mark>") && mPage.text.includes("past target"), "flagged message shown with the trigger words highlighted and overdue age");

  ok((await post(A, `/api/admin/users/${adminId}`, { action: "suspend", note: "self" })).status === 400, "an admin cannot suspend themselves");
  ok((await post(A, `/api/admin/users/${admin2Id}`, { action: "suspend", note: "other admin" })).status === 400, "admin accounts cannot be suspended from the console");
  ok((await post(A, `/api/admin/users/${ownerId}`, { action: "suspend" })).status === 400, "suspending needs a reason");
  r = await post(A, `/api/admin/messages/${flaggedMsg}`, { action: "suspend", note: "Asked for money before a visit" });
  const o = await user(ownerId);
  const v = await col("viewings").findOne({ _id: viewing });
  const m2 = await col("messages").findOne({ _id: flaggedMsg2 });
  ok(r.status === 200 && o.status === "suspended" && o.suspension.reason === "Asked for money before a visit", "confirming a scam message suspends the sender with the reason", r);
  ok((await listing(live)).status === "paused" && (await listing(live)).moderation.hold === "suspension", "suspension pauses the owner's live listings");
  ok(v.status === "cancelled" && v.cancelledBy === "landlord", "suspension cancels upcoming viewings");
  ok((await col("notifications").findOne({ user: tenantId, kind: "viewing", title: "A viewing was cancelled" })) !== null, "the tenant is warned about the cancelled viewing");
  ok(m2.flagReview?.outcome === "confirmed", "the sender's other flagged messages are settled too");
  ok((await page(O, "/dashboard")).status === 307, "suspended owner is signed out at once");
  ok((await post(O, `/api/listings/${live}/status`, { action: "resume" })).status === 401, "suspended owner's API calls are refused");
  ok((await post(A, `/api/admin/users/${ownerId}`, { action: "suspend", note: "again" })).status === 409, "suspending twice is refused");
  r = await post(A, `/api/admin/listings/${live}`, { action: "reinstate" });
  ok(r.status === 409, "a listing held by a suspension cannot be reinstated on its own", r);
  const uPage = await page(A, `/admin/users/${ownerId}`);
  ok(uPage.text.includes("Suspended") && uPage.text.includes("Asked for money before a visit") && uPage.text.includes("Restore account"), "member page shows the suspension and offers restore");
  ok(uPage.text.includes("Suspended sender of flagged message"), "member page lists the admin history");

  r = await post(A, `/api/admin/users/${ownerId}`, { action: "reinstate", note: "Appeal accepted" });
  ok(r.status === 200 && (await user(ownerId)).status === "active", "restore the account");
  l = await listing(live);
  ok(l.status === "paused" && l.moderation.hold === null, "listings stay paused but the suspension hold is lifted");
  r = await post(O, `/api/listings/${live}/status`, { action: "resume" });
  ok(r.status === 200 && (await listing(live)).status === "live", "restored owner resumes their listing", r);
  ok((await listing(pend)).moderation.hold === "admin", "a separate admin take-down stays held after the restore");

  /* ---- flagged message: false alarm ---- */
  const fm3 = (await col("messages").insertOne({ conversation: convo, sender: tenantId, body: "No advance first, we pay at signing", flagged: true, kind: "text", createdAt: new Date(), updatedAt: new Date() })).insertedId;
  created.messages.push(fm3);
  r = await post(A, `/api/admin/messages/${fm3}`, { action: "clear" });
  ok(r.status === 200 && (await col("messages").findOne({ _id: fm3 })).flagReview.outcome === "cleared", "false alarm clears the flag");
  ok((await post(A, `/api/admin/messages/${fm3}`, { action: "clear" })).status === 409, "a reviewed message cannot be decided again");

  /* ---- reviews ---- */
  const reviewId = (await col("reviews").insertOne({ agreement: new mongoose.Types.ObjectId(), reviewer: tenantId, reviewee: ownerId, revieweeRole: "landlord", rating: 1, scores: {}, comment: "Abusive test review", area: "", tenancyStart: "", tenancyMonths: 0, status: "published", createdAt: new Date(), updatedAt: new Date() })).insertedId;
  created.reviews.push(reviewId);
  ok((await page(A, "/admin/reviews?rating=low")).text.includes("Abusive test review"), "low-rating filter shows the review");
  ok((await post(A, `/api/admin/reviews/${reviewId}`, { action: "hide" })).status === 400, "hiding needs a reason");
  r = await post(A, `/api/admin/reviews/${reviewId}`, { action: "hide", note: "Abusive language" });
  ok(r.status === 200 && (await col("reviews").findOne({ _id: reviewId })).status === "hidden", "hide a review");
  r = await post(A, `/api/admin/reviews/${reviewId}`, { action: "publish" });
  ok(r.status === 200 && (await col("reviews").findOne({ _id: reviewId })).status === "published", "restore a review");

  /* ---- audit log ---- */
  const mine = await audit({ admin: adminId });
  const kinds = new Set(mine.map((a) => a.action));
  for (const k of ["listing.reject", "listing.approve", "listing.pause", "listing.reinstate", "listing.takedown", "report.pause", "identity.reveal", "identity.approve", "message.suspend", "user.reinstate", "message.clear", "review.hide", "review.publish"]) {
    ok(kinds.has(k), `audit log recorded ${k}`);
  }
  ok(mine.find((a) => a.action === "listing.reject")?.note === "Photos are not of this property", "audit entries keep the reason");
  const logPage = await page(A, `/admin/activity?admin=${adminId}&type=listing`);
  ok(logPage.text.includes("Rejected listing") && !logPage.text.includes("Verified National ID"), "activity log filters by admin and type");
  const AdminAction = mongoose.model("AdminActionProbe", new mongoose.Schema({}, { strict: false }), "adminactions");
  ok((await AdminAction.countDocuments({ admin: adminId })) === mine.length, "audit rows are stored in their own collection");
} catch (e) {
  console.error(e);
  failures++;
} finally {
  await col("adminactions").deleteMany({ admin: { $in: [adminId, admin2Id] } });
  await col("notifications").deleteMany({ user: { $in: created.users } });
  await col("reports").deleteMany({ listing: { $in: created.listings } });
  await col("messages").deleteMany({ _id: { $in: created.messages } });
  await col("viewings").deleteMany({ _id: { $in: created.viewings } });
  await col("reviews").deleteMany({ _id: { $in: created.reviews } });
  await col("conversations").deleteMany({ _id: { $in: created.conversations } });
  await col("listings").deleteMany({ _id: { $in: created.listings } });
  await col("users").deleteMany({ _id: { $in: created.users } });
  await mongoose.disconnect();
  console.log(failures ? `\n${failures} FAILED` : "\nALL PASSED");
  process.exit(failures ? 1 : 0);
}
