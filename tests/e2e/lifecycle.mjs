// End-to-end check: viewing queue, dashboard agreements, signing → rented, tenancy notice/move-out,
// identity verification with private documents, CSRF guard and page rendering.
// Usage: node tests/e2e/lifecycle.mjs   (dev server on :3000, local MongoDB on :27027)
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
async function api(cookie, method, url, body, headers = {}) {
  const res = await fetch(B + url, {
    method,
    headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}), ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
    redirect: "manual",
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {}
  return { status: res.status, json, text: text.replace(/<!-- -->/g, "") };
}
const page = (cookie, url) => api(cookie, "GET", url);

await mongoose.connect("mongodb://127.0.0.1:27027/tolet");
const db = mongoose.connection.db;
const col = (n) => db.collection(n);
const oid = (s) => new mongoose.Types.ObjectId(String(s));

const stamp = String(Date.now()).slice(-7);
const mk = async (phone, name, roles = ["tenant"]) =>
  (await col("users").insertOne({ phone, name, roles, activeRole: roles.includes("landlord") ? "landlord" : "tenant", status: "active", favourites: [], phoneReveals: [], phoneVerifiedAt: new Date(), identity: { status: "none", documents: [] }, createdAt: new Date(), updatedAt: new Date() })).insertedId;
const ownerId = await mk(`+88015${stamp}1`, "Owner Test", ["tenant", "landlord"]);
const t1Id = await mk(`+88016${stamp}1`, "Tenant One");
const t2Id = await mk(`+88016${stamp}2`, "Tenant Two");
const t3Id = await mk(`+88016${stamp}3`, "Tenant Three");
const adminId = (await col("users").findOne({ roles: "admin" }))._id;
const newPhone = `017${stamp}9`;
const [O, T1, T2, T3, A] = await Promise.all([ownerId, t1Id, t2Id, t3Id, adminId].map(sessionFor));
const created = { users: [ownerId, t1Id, t2Id, t3Id], media: [] };

const src = await col("listings").findOne({ status: "live", agent: null });
const { _id: _x, ...clone } = src;
const listingId = (
  await col("listings").insertOne({
    ...clone,
    owner: ownerId,
    title: `Lifecycle test ${stamp}`,
    status: "live",
    viewing: { days: [0, 1, 2, 3, 4, 5, 6], from: "09:00", to: "21:00", slotMinutes: 30 },
    stats: { views: 0, saves: 0, leads: 0, phoneReveals: 0 },
    expiresAt: new Date(Date.now() + 20 * 86_400_000),
  })
).insertedId;

try {
  /* ---------- CSRF ---------- */
  const evil = await api(T1, "POST", `/api/listings/${listingId}/favourite`, {}, { origin: "https://evil.example" });
  ok(evil.status === 403, "csrf: cross-site POST is blocked", evil.status);
  const same = await api(T1, "POST", `/api/listings/${listingId}/favourite`, {}, { origin: B });
  ok(same.status === 200, "csrf: same-origin POST is allowed", same.status);

  /* ---------- Viewing queue ---------- */
  const slots = (await api(T1, "GET", `/api/listings/${listingId}/slots`)).json.days.flatMap((d) => d.slots.map((s) => s.startsAt));
  const v1 = await api(T1, "POST", `/api/listings/${listingId}/viewings`, { startsAt: slots[0] });
  const v2 = await api(T2, "POST", `/api/listings/${listingId}/viewings`, { startsAt: slots[1] });
  ok(v1.status === 200 && v2.status === 200, "queue: two tenants book viewings", [v1.json, v2.json]);
  const p2 = await page(T2, `/listings/${listingId}`);
  ok(p2.text.includes("You are 2nd in line"), "queue: second tenant sees they are 2nd in line");
  const p3 = await page(T3, `/listings/${listingId}`);
  ok(p3.text.includes("2 people have") && p3.text.includes("3rd in line"), "queue: a new visitor sees 2 ahead and would be 3rd");
  const vp = await page(T1, "/viewings");
  ok(vp.text.includes("1st of 2 in line"), "queue: viewings page shows position");
  const dash0 = await page(O, "/dashboard");
  ok(dash0.text.includes("2 people lined up to view"), "queue: owner dashboard shows people lined up");

  /* ---------- Agreement prepared from the dashboard ---------- */
  const a = await api(O, "POST", "/api/agreements", { listingId: String(listingId) });
  ok(a.status === 200 && !a.json.existing, "agreement: owner starts a draft from a listing", a.json);
  const aid = a.json.id;
  const draft = await col("agreements").findOne({ _id: oid(aid) });
  ok(draft.tenant === null && draft.terms.monthlyRent === src.rent, "agreement: draft has no tenant yet and terms come from the listing");
  const sendEarly = await api(O, "POST", `/api/agreements/${aid}/action`, { action: "send" });
  ok(sendEarly.status === 400 && /Choose the tenant/.test(sendEarly.json.error), "agreement: cannot send without a tenant", sendEarly.json);
  const other = await api(T2, "POST", "/api/agreements", { listingId: String(listingId) });
  ok(other.status === 403, "agreement: only the owner can prepare one", other.status);

  const byPhone = await api(O, "POST", `/api/agreements/${aid}/tenant`, { phone: newPhone, name: "Brand New Person" });
  const newUser = await col("users").findOne({ phone: `+88${newPhone}` });
  if (newUser) created.users.push(newUser._id);
  ok(byPhone.status === 200 && newUser?.name === "Brand New Person", "agreement: tenant added by phone creates their account", byPhone.json);
  const convo1 = await col("conversations").findOne({ listing: listingId, tenant: t1Id });
  const pick = await api(O, "POST", `/api/agreements/${aid}/tenant`, { conversationId: String(convo1._id) });
  const afterPick = await col("agreements").findOne({ _id: oid(aid) });
  ok(pick.status === 200 && String(afterPick.tenant) === String(t1Id) && afterPick.terms.tenantName === "Tenant One", "agreement: owner switches to a tenant who enquired", pick.json);
  const hidden = await page(T1, `/agreements/${aid}`);
  ok(hidden.status === 404, "agreement: tenant cannot see a draft before it is sent", hidden.status);

  // A competing agreement with tenant two, which must be cancelled when tenant one signs.
  const convo2 = await col("conversations").findOne({ listing: listingId, tenant: t2Id });
  const rival = await api(O, "POST", "/api/agreements", { conversationId: String(convo2._id) });

  ok((await api(O, "POST", `/api/agreements/${aid}/action`, { action: "send" })).status === 200, "agreement: sent to tenant");
  ok((await page(T1, `/agreements/${aid}`)).status === 200, "agreement: tenant can open it once sent");
  ok((await api(T1, "POST", `/api/agreements/${aid}/action`, { action: "accept" })).status === 200, "agreement: tenant accepts");
  for (const [who, name] of [
    [O, "Owner Test"],
    [T1, "Tenant One"],
  ]) {
    const code = await api(who, "POST", `/api/agreements/${aid}/sign`, { step: "code" });
    const sign = await api(who, "POST", `/api/agreements/${aid}/sign`, { step: "sign", code: code.json.devCode, fullName: name, consent: true });
    ok(sign.status === 200, `agreement: ${name} signs`, sign.json);
  }

  /* ---------- Rented ---------- */
  const l = await col("listings").findOne({ _id: listingId });
  ok(l.status === "rented", "rented: listing is marked rented after both signatures", l.status);
  const tenancy = await col("tenancies").findOne({ agreement: oid(aid) });
  ok(tenancy?.status === "active" && String(tenancy.tenant) === String(t1Id), "rented: tenancy created for the tenant");
  const v2doc = await col("viewings").findOne({ _id: oid(v2.json.id) });
  ok(v2doc.status === "cancelled", "rented: other tenant's open viewing is cancelled", v2doc.status);
  const rivalDoc = await col("agreements").findOne({ _id: oid(rival.json.id) });
  ok(rivalDoc.status === "cancelled", "rented: competing agreement is cancelled", rivalDoc.status);
  const told = await col("messages").findOne({ conversation: convo2._id, body: /has now been rented/ });
  ok(!!told, "rented: other enquirer is told in chat");
  const search = await api(null, "GET", `/search?q=${encodeURIComponent(`Lifecycle test ${stamp}`)}`);
  ok(search.status === 200 && !search.text.includes(`/listings/${listingId}`), "rented: home no longer appears in search");
  const relist = await api(O, "POST", `/api/listings/${listingId}/status`, { action: "renew" });
  ok(relist.status === 409, "rented: cannot relist during an active tenancy", relist.json);

  const home = await page(T1, "/my-home");
  ok(home.status === 200 && home.text.includes(`Lifecycle test ${stamp}`) && home.text.includes("Next rent due"), "my home: tenant sees the rented home and rent dates");
  const lp = await page(T1, `/listings/${listingId}`);
  ok(lp.text.includes("This is your home"), "my home: listing page recognises the tenant");
  const dash = await page(O, "/dashboard");
  ok(dash.text.includes("Tenant One") && dash.text.includes("Rented · tenancy active"), "dashboard: owner sees the tenancy");

  /* ---------- Notice and move-out ---------- */
  const tid = String(tenancy._id);
  const today = new Date(Date.now() + 6 * 3_600_000).toISOString().slice(0, 10);
  const shortNotice = await api(T1, "POST", `/api/tenancies/${tid}`, { action: "give_notice", moveOutDate: today });
  ok(shortNotice.status === 400 && /notice/.test(shortNotice.json.error), "notice: shorter than agreed needs explicit confirmation", shortNotice.json);
  const later = new Date(Date.now() + 75 * 86_400_000).toISOString().slice(0, 10);
  const n1 = await api(T1, "POST", `/api/tenancies/${tid}`, { action: "give_notice", moveOutDate: later, reason: "Moving for work" });
  ok(n1.status === 200 && n1.json.status === "notice", "notice: tenant gives notice", n1.json);
  ok((await api(T2, "POST", `/api/tenancies/${tid}`, { action: "withdraw_notice" })).status === 404, "notice: outsiders cannot touch the tenancy");
  const early = await api(O, "POST", `/api/tenancies/${tid}`, { action: "end" });
  ok(early.status === 409, "notice: move-out cannot be confirmed before the date", early.json);
  const relist2 = await api(O, "POST", `/api/listings/${listingId}/status`, { action: "renew" });
  const l2 = await col("listings").findOne({ _id: listingId });
  ok(relist2.status === 200 && l2.status === "live" && l2.availableFrom.toISOString().slice(0, 10) >= later.slice(0, 10).replace(/-\d\d$/, ""), "notice: owner relists, available from the move-out date", relist2.json);
  const wd = await api(T1, "POST", `/api/tenancies/${tid}`, { action: "withdraw_notice" });
  ok(wd.status === 409, "notice: cannot withdraw once the home is relisted", wd.json);
  await api(O, "POST", `/api/listings/${listingId}/status`, { action: "pause" });
  ok((await api(T1, "POST", `/api/tenancies/${tid}`, { action: "withdraw_notice" })).status === 200, "notice: withdrawn after the owner pauses the listing");
  const n2 = await api(T1, "POST", `/api/tenancies/${tid}`, { action: "give_notice", moveOutDate: today, acceptShort: true });
  ok(n2.status === 200, "notice: short notice accepted with confirmation", n2.json);
  const end = await api(O, "POST", `/api/tenancies/${tid}`, { action: "end" });
  const tEnd = await col("tenancies").findOne({ _id: oid(tid) });
  ok(end.status === 200 && tEnd.status === "ended", "move-out: owner confirms and the tenancy ends", end.json);

  /* ---------- Identity verification ---------- */
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
  const up = async () => {
    const fd = new FormData();
    fd.append("purpose", "identity");
    fd.append("files", new Blob([png], { type: "image/png" }), "id.png");
    const r = await fetch(B + "/api/uploads", { method: "POST", headers: { cookie: T1 }, body: fd });
    return (await r.json()).files[0].id;
  };
  const front = await up();
  const back = await up();
  created.media.push(front, back);
  ok((await fetch(`${B}/api/media/${front}`)).status === 404, "identity: document is not public");
  ok((await fetch(`${B}/api/media/${front}`, { headers: { cookie: T2 } })).status === 404, "identity: other users cannot open it");
  const mine = await fetch(`${B}/api/media/${front}`, { headers: { cookie: T1 } });
  ok(mine.status === 200 && mine.headers.get("cache-control").includes("no-store"), "identity: owner of the document can open it, not cached");
  ok((await fetch(`${B}/api/media/${front}`, { headers: { cookie: A } })).status === 200, "identity: admin can open it");
  const badNid = await api(T1, "POST", "/api/me/identity", { fullName: "Tenant One", dateOfBirth: "1990-01-01", nid: "123", documents: [front, back] });
  ok(badNid.status === 400, "identity: invalid NID rejected", badNid.json);
  const stolen = await api(T2, "POST", "/api/me/identity", { fullName: "Tenant Two", dateOfBirth: "1990-01-01", nid: "1234567890", documents: [front, back] });
  ok(stolen.status === 400, "identity: cannot submit someone else's photos", stolen.json);
  const sub = await api(T1, "POST", "/api/me/identity", { fullName: "Tenant One", dateOfBirth: "1990-01-01", nid: "1990 2690 1234 5", documents: [front, back] });
  const u1 = await col("users").findOne({ _id: t1Id });
  ok(sub.status === 200 && u1.identity.status === "pending" && u1.identity.nidLast4 === "2345" && !u1.identity.nidEncrypted.includes("1990269012345"), "identity: submitted, number stored encrypted", sub.json);
  const adminPage = await page(A, "/admin/identity");
  ok(adminPage.text.includes("2345") && !adminPage.text.includes("1990269012345"), "identity: the ID page shows only the last 4 digits");
  const revealed = await api(A, "POST", `/api/admin/identity/${t1Id}/reveal`);
  ok(revealed.json?.nid === "1990269012345", "identity: admin reveals the decrypted number for review (audited)", revealed.json);
  ok((await api(T1, "POST", `/api/admin/identity/${t1Id}`, { action: "approve" })).status === 403, "identity: non-admins cannot approve");
  ok((await api(A, "POST", `/api/admin/identity/${t1Id}`, { action: "approve" })).status === 200, "identity: admin approves");
  const convoPage = await page(O, `/messages/${convo1._id}`);
  ok(convoPage.text.includes("National ID verified"), "identity: owner sees the tenant's ID verified mark in chat");

  /* ---------- Pages ---------- */
  for (const [who, url] of [
    [null, "/"],
    [null, "/search"],
    [null, "/robots.txt"],
    [null, "/sitemap.xml"],
    [null, "/api/health"],
    [O, "/dashboard"],
    [O, "/agreements"],
    [O, "/agreements/new"],
    [O, `/agreements/${aid}`],
    [T1, "/my-home"],
    [T1, "/account"],
    [T1, "/viewings"],
    [A, "/admin"],
    [null, "/plans"],
  ]) {
    const r = await page(who, url);
    ok(r.status === 200, `page renders: ${url}`, r.status);
  }
  const headers = (await fetch(B + "/")).headers;
  ok(headers.get("x-frame-options") === "DENY" && headers.get("x-content-type-options") === "nosniff" && !headers.get("x-powered-by"), "security headers are set");
} finally {
  /* ---------- Cleanup: only what this test created ---------- */
  const users = created.users;
  const convos = (await col("conversations").find({ $or: [{ listing: listingId }, { tenant: { $in: users } }, { landlord: { $in: users } }] }).toArray()).map((c) => c._id);
  await col("adminactions").deleteMany({ subject: t1Id });
  await col("messages").deleteMany({ conversation: { $in: convos } });
  await col("conversations").deleteMany({ _id: { $in: convos } });
  await col("viewings").deleteMany({ listing: listingId });
  await col("agreements").deleteMany({ listing: listingId });
  await col("tenancies").deleteMany({ listing: listingId });
  await col("notifications").deleteMany({ user: { $in: users } });
  await col("otps").deleteMany({ phone: { $in: (await col("users").find({ _id: { $in: users } }).toArray()).map((u) => u.phone) } });
  await col("listings").deleteOne({ _id: listingId });
  await col("users").updateMany({}, { $pull: { favourites: listingId } });
  await col("users").deleteMany({ _id: { $in: users } });
  for (const m of created.media) {
    await col("media.files").deleteOne({ _id: oid(m) });
    await col("media.chunks").deleteMany({ files_id: oid(m) });
  }
  await mongoose.disconnect();
  console.log(failures ? `\n${failures} FAILED` : "\nALL PASSED");
  process.exit(failures ? 1 : 0);
}
