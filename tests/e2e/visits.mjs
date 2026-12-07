// End-to-end check: visit booking, the confirm / reschedule / cancel flow, past visits, viewing hours.
// Usage: node tests/e2e/visits.mjs   (dev server on :3000, local MongoDB on :27027)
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
const t3Id = await mk(`+88016${stamp}3`, "Tenant Three");
const [O, T1, T3] = await Promise.all([ownerId, t1Id, t3Id].map(sessionFor));
const created = { users: [ownerId, t1Id, t3Id], media: [] };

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
  /* ---------- Visits only ---------- */
  const slotsRes = await api(T1, "GET", `/api/listings/${listingId}/slots`);
  const slots = slotsRes.json.days.flatMap((d) => d.slots.map((s) => s.startsAt));
  ok(slotsRes.status === 200 && slots.length > 10 && !("modes" in slotsRes.json), "slots list free times and no viewing modes", Object.keys(slotsRes.json));
  const b = await api(T1, "POST", `/api/listings/${listingId}/viewings`, { startsAt: slots[0], note: "test" });
  ok(b.status === 200, "tenant books a visit with just a time", b.json);
  const doc = await col("viewings").findOne({ _id: oid(b.json.id) });
  ok(doc && !("mode" in doc), "no viewing mode is stored");
  const listingPage = await page(T3, `/listings/${listingId}`);
  ok(listingPage.text.includes("Book a visit") && !/video/i.test(listingPage.text.replace(/<script[\s\S]*?<\/script>/g, "")), "listing page offers a visit and says nothing about video");
  const confirm = await api(O, "POST", `/api/viewings/${b.json.id}`, { action: "confirm", reply: "See you" });
  ok(confirm.status === 200 && confirm.json.status === "confirmed", "owner confirms", confirm.json);
  const convo = b.json.conversationId;
  const msgs = (await col("messages").find({ conversation: oid(convo), kind: "system" }).toArray()).map((m) => m.body);
  ok(msgs.some((m) => m.startsWith("Requested a visit on ")) && msgs.some((m) => m.startsWith("Confirmed the visit on ")), "chat events read as visits", msgs);
  const note = await col("notifications").findOne({ user: t1Id, title: "Your visit is confirmed" });
  ok(!!note, "tenant is told the visit is confirmed");
  const vp = await page(T1, "/viewings");
  ok(vp.status === 200 && vp.text.includes("Address:") && !vp.text.includes("Join video call"), "viewings page shows the address and no call button");
  const chat = await page(T1, `/messages/${convo}`);
  ok(chat.status === 200 && chat.text.includes("Visit "), "chat shows the upcoming visit", chat.status);
  const propose = await api(O, "POST", `/api/viewings/${b.json.id}`, { action: "propose", startsAt: slots[4] });
  ok(propose.status === 200 && propose.json.status === "requested", "owner suggests another time", propose.json);
  const accept = await api(T1, "POST", `/api/viewings/${b.json.id}`, { action: "accept" });
  ok(accept.status === 200 && accept.json.status === "confirmed", "tenant accepts it", accept.json);
  const cancel = await api(T1, "POST", `/api/viewings/${b.json.id}`, { action: "cancel" });
  ok(cancel.status === 200 && cancel.json.status === "cancelled", "tenant cancels", cancel.json);

  /* ---------- Owner settings ---------- */
  const settings = { days: [1, 2, 3], from: "10:00", to: "18:00", slotMinutes: 30 };
  const save = await api(O, "PATCH", `/api/listings/${listingId}/viewing-settings`, settings);
  ok(save.status === 200, "owner saves viewing hours without visit types", save.json);
  const saved = (await col("listings").findOne({ _id: listingId })).viewing;
  ok(!("video" in saved) && !("inPerson" in saved) && saved.days.join() === "1,2,3", "saved hours hold no visit types", saved);
  const op = await page(O, "/viewings");
  ok(op.status === 200 && op.text.includes("Mon, Tue, Wed") && !/video/i.test(op.text.replace(/<script[\s\S]*?<\/script>/g, "")), "owner viewings page summarises the days");
  const dash = await page(O, "/dashboard");
  ok(dash.status === 200, "owner dashboard renders", dash.status);

  /* ---------- Visits whose time has passed ---------- */
  const hours = 3_600_000;
  const past = async (status) =>
    (await col("viewings").insertOne({ listing: listingId, tenant: t1Id, landlord: ownerId, conversation: oid(convo), startsAt: new Date(Date.now() - 26 * hours), endsAt: new Date(Date.now() - 25.5 * hours), status, proposedBy: "tenant", note: "", reply: "", cancelledBy: null, createdAt: new Date(), updatedAt: new Date() })).insertedId;
  const held = await past("confirmed");
  await past("requested");
  const old = await page(O, "/viewings");
  ok(old.text.includes("Time passed") && old.text.includes("Not confirmed in time"), "past visits are labelled as past");
  ok(old.text.includes("Mark as done") && !old.text.includes("Your reply needed"), "owner can still mark a past visit done, and is not asked to reply");
  const done = await api(O, "POST", `/api/viewings/${held}`, { action: "complete" });
  ok(done.status === 200 && done.json.status === "completed", "marking it done works", done.json);

  /* ---------- Terms and privacy ---------- */
  for (const url of ["/terms", "/privacy"]) {
    const r = await page(null, url);
    ok(r.status === 200 && r.text.includes("Last updated"), `${url} is public`, r.status);
  }
  const loginPage = await page(null, "/login");
  ok(loginPage.text.includes('href="/terms"') && loginPage.text.includes('href="/privacy"'), "sign-in links to both");

  /* ---------- The call feature is gone ---------- */
  ok((await page(T1, `/viewings/${b.json.id}/call`)).status === 404, "call page no longer exists");
  ok((await api(T1, "GET", `/api/viewings/${b.json.id}/signal`)).status === 404, "signalling API no longer exists");
  const head = await fetch(B + "/");
  ok(/camera=\(\), microphone=\(\)/.test(head.headers.get("permissions-policy") ?? ""), "camera and microphone are blocked by policy", head.headers.get("permissions-policy"));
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
