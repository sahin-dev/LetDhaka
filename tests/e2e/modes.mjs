// End-to-end check: separate tenant / owner accounts with switching, admin-only accounts.
// Usage: node tests/e2e/modes.mjs   (dev server on :3000, local MongoDB on :27027)
import { createRequire } from "node:module";
import path from "node:path";

const project = process.argv[2] ?? process.cwd();
const require = createRequire(path.join(project, "package.json"));
const mongoose = require("mongoose");
const { SignJWT } = require("jose");
require("@next/env").loadEnvConfig(project, true);
const secret = new TextEncoder().encode(process.env.SESSION_SECRET ?? "dev-only-insecure-secret-change-me-0123456789");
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
const goesTo = (r, prefix) => [307, 308, 303].includes(r.status) && decodeURIComponent(r.location).replace(B, "").startsWith(prefix);

await mongoose.connect("mongodb://127.0.0.1:27027/tolet");
const col = (n) => mongoose.connection.db.collection(n);
const stamp = String(Date.now()).slice(-7);
const mk = async (phone, name, roles, activeRole) =>
  (await col("users").insertOne({ phone, name, roles, activeRole, status: "active", favourites: [], phoneReveals: [], phoneVerifiedAt: new Date(), identity: { status: "none", documents: [] }, createdAt: new Date(), updatedAt: new Date() })).insertedId;

const ownerId = await mk(`+88015${stamp}3`, "Mode Owner", ["tenant", "landlord"], "landlord");
const tenantId = await mk(`+88016${stamp}3`, "Mode Tenant", ["tenant"], "tenant");
const adminId = await mk(`+88017${stamp}3`, "Mode Admin", ["admin"], undefined);
const legacyAdminId = await mk(`+88018${stamp}3`, "Legacy Admin", ["tenant", "landlord", "admin"], "landlord");
const [O, T, A, LA] = await Promise.all([ownerId, tenantId, adminId, legacyAdminId].map(sessionFor));
const setMode = (id, m) => col("users").updateOne({ _id: id }, { $set: { activeRole: m } });

const src = await col("listings").findOne({ status: "live", agent: null });
const { _id: _x, ...clone } = src;
const listingId = (await col("listings").insertOne({ ...clone, owner: ownerId, title: `Mode test ${stamp}`, status: "live", publishedAt: new Date() })).insertedId;
const otherListing = await col("listings").findOne({ status: "live", agent: null, owner: { $ne: ownerId } });
const convoId = (
  await col("conversations").insertOne({ listing: listingId, tenant: tenantId, landlord: ownerId, status: "new", lastMessage: "Is it available?", lastMessageAt: new Date(), unreadTenant: 0, unreadLandlord: 1, createdAt: new Date(), updatedAt: new Date() })
).insertedId;

try {
  /* ---- pages: each account reaches only its own ---- */
  ok(goesTo(await page(O, "/my-home"), "/switch?to=tenant&next=/my-home"), "owner account: My home offers the switch to tenant");
  ok(goesTo(await page(O, "/saved"), "/switch?to=tenant"), "owner account: saved homes offer the switch");
  ok(goesTo(await page(O, "/search?area=gulshan"), "/switch?to=tenant&next=/search"), "owner account: search offers the switch");
  ok(goesTo(await page(O, "/"), "/dashboard"), "owner account: home page opens the dashboard");
  ok((await page(O, "/dashboard")).status === 200, "owner account: dashboard opens");
  ok(goesTo(await page(T, "/dashboard"), "/switch?to=landlord&next=/dashboard"), "tenant account: dashboard offers the switch to owner");
  ok(goesTo(await page(T, "/dashboard/listings/new"), "/switch?to=landlord"), "tenant account: List a property offers the switch");
  ok(goesTo(await page(T, "/agreements/new"), "/switch?to=landlord"), "tenant account: preparing an agreement offers the switch");
  ok((await page(T, "/my-home")).status === 200, "tenant account: My home opens");
  ok(goesTo(await page(T, "/admin"), "/"), "tenant account: admin console is closed");

  for (const url of ["/", "/search", "/dashboard", "/my-home", "/messages", "/viewings", "/agreements", "/account", "/plans", "/for-you", `/switch?to=tenant`]) {
    ok(goesTo(await page(A, url), "/admin"), `admin account: ${url} goes back to the admin console`);
  }
  ok((await page(A, "/admin")).status === 200, "admin account: console opens");
  ok(goesTo(await page(LA, "/dashboard"), "/admin"), "admin who also had owner roles is still admin-only");

  /* ---- switch page ---- */
  const sw = await page(T, "/switch?to=landlord&next=/dashboard");
  ok(sw.status === 200 && sw.text.includes("Open your owner account"), "switch page: first time offers to open the owner account", sw.status);
  const sw2 = await page(O, "/switch?to=tenant&next=/my-home");
  ok(sw2.status === 200 && sw2.text.includes("This is in your tenant account") && sw2.text.includes("Stay in my owner account"), "switch page: explains which account the page is in");
  ok(goesTo(await page(O, "/switch?to=landlord&next=/dashboard"), "/dashboard"), "switch page: already in that account continues straight on");
  ok(goesTo(await page(O, "/switch?to=tenant&next=//evil.example"), "/switch") === false, "switch page: ignores off-site next");

  /* ---- header shows only the current account's features ---- */
  const tHome = await page(T, "/");
  ok(tHome.text.includes('href="/my-home"') && !tHome.text.includes('aria-current="page" href="/dashboard"') && !/>Dashboard</.test(tHome.text), "tenant header: tenant links, no owner dashboard");
  const oDash = await page(O, "/dashboard");
  ok(/>Enquiries</.test(oDash.text) && !oDash.text.includes('href="/my-home"') && !oDash.text.includes('href="/saved"') && !oDash.text.includes('href="/search"'), "owner header and footer: owner links, no tenant links");
  const aPage = await page(A, "/admin");
  ok(!aPage.text.includes('href="/dashboard"') && !aPage.text.includes('href="/my-home"') && !aPage.text.includes('href="/messages"') && !aPage.text.includes('href="/search"') && !aPage.text.includes('href="/dashboard/listings/new"'), "admin header and footer: admin console only");

  /* ---- shared pages are filtered by account ---- */
  const oInbox = await page(O, "/messages");
  ok(oInbox.text.includes(`/messages/${convoId}`) && oInbox.text.includes("Tenants asking about your homes"), "owner inbox lists enquiries");
  await setMode(ownerId, "tenant");
  const oInboxT = await page(O, "/messages");
  ok(!oInboxT.text.includes(`/messages/${convoId}`), "same person in tenant account does not see owner enquiries");
  ok(goesTo(await page(O, `/messages/${convoId}`), `/switch?to=landlord&next=/messages/${convoId}`), "opening an owner chat from the tenant account offers the switch");
  const msgFromWrong = await api(O, "POST", `/api/conversations/${convoId}/messages`, { body: "Yes it is" });
  ok(msgFromWrong.status === 403 && /owner account/.test(msgFromWrong.json?.error), "API: owner reply refused from the tenant account", msgFromWrong.json);
  await setMode(ownerId, "landlord");
  ok((await api(O, "POST", `/api/conversations/${convoId}/messages`, { body: "Yes it is" })).status === 200, "API: owner reply works from the owner account");
  ok((await page(O, `/messages/${convoId}`)).status === 200, "owner chat opens in the owner account");

  /* ---- API: features belong to one account ---- */
  const fav = await api(O, "POST", `/api/listings/${otherListing._id}/favourite`);
  ok(fav.status === 403 && /tenant account/.test(fav.json?.error), "API: owner account cannot save homes", fav.json);
  ok((await api(O, "POST", `/api/listings/${otherListing._id}/contact`, { message: "Hello there, is it free?" })).status === 403, "API: owner account cannot send enquiries");
  ok((await api(O, "PATCH", "/api/me", { preferences: { householdType: null, budgetMin: null, budgetMax: null, areas: [], workArea: null, unitTypes: [], bedrooms: null, mustHaves: [], moveIn: null } })).status === 403, "API: owner account cannot change home preferences");
  const newListing = await api(T, "POST", "/api/listings", {});
  ok(newListing.status === 403 && /owner account/.test(newListing.json?.error), "API: tenant account cannot post a listing", newListing.json);
  ok((await api(T, "POST", `/api/listings/${listingId}/status`, { status: "paused" })).status === 403, "API: tenant account cannot change listing status");
  ok((await api(T, "POST", "/api/subscriptions", { plan: "landlord_plus" })).status === 403, "API: owner plan cannot be bought from the tenant account");
  ok((await api(A, "POST", `/api/listings/${otherListing._id}/favourite`)).status === 403, "API: admin account cannot use tenant features");
  ok((await api(A, "POST", "/api/listings", {})).status === 403, "API: admin account cannot use owner features");
  ok((await api(A, "POST", "/api/uploads")).status === 403, "API: admin account cannot upload");
  const aSwitch = await api(A, "POST", "/api/me/mode", { mode: "tenant" });
  ok(aSwitch.status === 403, "API: admin account cannot switch", aSwitch.json);
  ok((await api(O, "POST", `/api/admin/listings/${listingId}`, { action: "approve" })).status === 403, "API: non-admins cannot use admin APIs");

  /* ---- switching ---- */
  const s1 = await api(T, "POST", "/api/me/mode", { mode: "landlord" });
  const tu = await col("users").findOne({ _id: tenantId });
  ok(s1.status === 200 && s1.json?.home === "/dashboard" && tu.activeRole === "landlord" && tu.roles.includes("landlord"), "switch to owner opens the owner account", s1.json);
  ok((await page(T, "/dashboard")).status === 200, "after switching, the dashboard opens");
  ok(goesTo(await page(T, "/my-home"), "/switch?to=tenant"), "after switching, tenant pages offer the switch back");
  const s2 = await api(T, "POST", "/api/me/mode", { mode: "tenant" });
  ok(s2.status === 200 && (await col("users").findOne({ _id: tenantId })).activeRole === "tenant", "switch back to tenant");
  ok((await api(T, "POST", "/api/me/mode", { mode: "admin" })).status === 400, "cannot switch into admin");

  /* ---- notifications follow the account ---- */
  await col("notifications").deleteMany({ user: ownerId });
  await col("notifications").insertMany([
    { user: ownerId, audience: "landlord", kind: "lead", title: "Owner note", body: "", link: "", readAt: null, createdAt: new Date(), updatedAt: new Date() },
    { user: ownerId, audience: "tenant", kind: "saved_search", title: "Tenant note", body: "", link: "", readAt: null, createdAt: new Date(), updatedAt: new Date() },
    { user: ownerId, audience: "any", kind: "identity", title: "Shared note", body: "", link: "", readAt: null, createdAt: new Date(), updatedAt: new Date() },
  ]);
  const n1 = await api(O, "GET", "/api/notifications");
  const titles = (n1.json?.items ?? []).map((i) => i.title);
  ok(titles.includes("Owner note") && titles.includes("Shared note") && !titles.includes("Tenant note"), "owner account sees owner and shared notifications only", titles);
  ok(n1.json?.otherUnread === 1, "the other account's news is counted for the switcher", n1.json?.otherUnread);
  await api(O, "POST", "/api/notifications");
  ok((await col("notifications").findOne({ user: ownerId, title: "Tenant note" })).readAt === null, "marking read leaves the other account's notifications unread");
  await setMode(ownerId, "tenant");
  const n2 = await api(O, "GET", "/api/notifications");
  ok((n2.json?.items ?? []).some((i) => i.title === "Tenant note" && !i.read) && !(n2.json?.items ?? []).some((i) => i.title === "Owner note"), "tenant account sees its own notifications");
  await setMode(ownerId, "landlord");
  ok((await col("notifications").countDocuments({ audience: { $exists: false } })) === 0, "older notifications were given an account");

  /* ---- listing page ---- */
  const lpOwnerOther = await page(O, `/listings/${otherListing._id}`);
  ok(lpOwnerOther.text.includes("You are in your owner account") && !lpOwnerOther.text.includes("Book a visit") && !lpOwnerOther.text.includes("Message the owner"), "listing page in owner account: no tenant actions, switch offered");
  const lpOwnOwner = await page(O, `/listings/${listingId}`);
  ok(lpOwnOwner.text.includes("Edit listing"), "own listing in owner account: owner tools");
  await setMode(ownerId, "tenant");
  const lpOwnTenant = await page(O, `/listings/${listingId}`);
  ok(lpOwnTenant.text.includes("This is your listing") && !lpOwnTenant.text.includes("Edit listing"), "own listing in tenant account: switch offered, no owner tools");
  await setMode(ownerId, "landlord");
  const lpAdmin = await page(A, `/listings/${otherListing._id}`);
  ok(lpAdmin.status === 200 && lpAdmin.text.includes("Admin view") && !lpAdmin.text.includes("Message the owner"), "listing page for admin: read-only");
  const lpTenant = await page(T, `/listings/${otherListing._id}`);
  ok(lpTenant.text.includes("Message the owner") || lpTenant.text.includes("Continue conversation"), "listing page for tenant: tenant actions");

  /* ---- plans and profile ---- */
  const pT = await page(T, "/plans");
  ok(pT.text.includes("ToLet Plus for tenants") && !pT.text.includes("ToLet Plus for owners"), "plans: tenant account sees the tenant plan only");
  const acc = await page(O, "/account");
  ok(acc.text.includes("Owner account") && acc.text.includes("Using now") && acc.text.includes("Switch to tenant"), "profile shows both accounts and the switch");
} finally {
  await col("notifications").deleteMany({ user: { $in: [ownerId, tenantId, adminId, legacyAdminId] } });
  await col("messages").deleteMany({ conversation: convoId });
  await col("conversations").deleteMany({ _id: convoId });
  await col("listings").deleteMany({ _id: listingId });
  await col("users").deleteMany({ _id: { $in: [ownerId, tenantId, adminId, legacyAdminId] } });
  await mongoose.disconnect();
}
console.log(failures ? `\n${failures} FAILED` : "\nALL PASSED");
process.exit(failures ? 1 : 0);
