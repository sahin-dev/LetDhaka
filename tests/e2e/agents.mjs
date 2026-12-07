// End-to-end check of the agent feature: applying and approval, owner permission, contact only through the
// agent, the charge from listing to receipt, disputes, suspension and ending an arrangement.
// Usage: node tests/e2e/agents.mjs   (dev server on :3000, local MongoDB on :27027)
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
const post = (cookie, url, body) => api(cookie, "POST", url, body);
const goesTo = (r, prefix) => [307, 308, 303].includes(r.status) && decodeURIComponent(r.location).replace(B, "").startsWith(prefix);

await mongoose.connect("mongodb://127.0.0.1:27027/tolet");
const col = (n) => mongoose.connection.db.collection(n);
const oid = (s) => new mongoose.Types.ObjectId(String(s));
const stamp = String(Date.now()).slice(-7);
const phones = [];
const mk = async (prefix, name, roles, activeRole, extra = {}) => {
  const phone = `+880${prefix}${stamp}6`;
  phones.push(phone);
  return (
    await col("users").insertOne({ phone, name, roles, activeRole, status: "active", favourites: [], phoneReveals: [], phoneVerifiedAt: new Date(), identity: { status: "none", documents: [] }, createdAt: new Date(), updatedAt: new Date(), ...extra })
  ).insertedId;
};
const verified = { identity: { status: "verified", fullName: "Test", dateOfBirth: "1990-01-01", nidLast4: "1111", documents: [] } };

const agentId = await mk("13", "Agent Person", ["tenant"], "tenant", verified);
const unverifiedId = await mk("14", "No Nid", ["tenant"], "tenant");
const rivalId = await mk("15", "Other Person", ["tenant"], "tenant", verified);
const tenantId = await mk("16", "Agent Tenant", ["tenant"], "tenant");
const tenant2Id = await mk("17", "Second Tenant", ["tenant"], "tenant");
const adminId = await mk("18", "Agent Test Admin", ["admin"], undefined);
const [AG, UN, RV, T, T2, A] = await Promise.all([agentId, unverifiedId, rivalId, tenantId, tenant2Id, adminId].map(sessionFor));
const user = (id) => col("users").findOne({ _id: id });
const listing = (id) => col("listings").findOne({ _id: oid(id) });
const setMode = (id, m) => col("users").updateOne({ _id: id }, { $set: { activeRole: m } });

// Owners the agent will add by phone number.
const ownerPhones = [1, 2, 3].map((n) => `+88019${stamp}${n}`);
phones.push(...ownerPhones);
const local = (p) => p.slice(3);

const src = await col("listings").findOne({ status: "live", agent: null, "images.2": { $exists: true } });
const area = src.area;
const otherAreas = ["mohammadpur", "gulshan", "uttara", "mirpur-10", "banani", "dhanmondi"].filter((a) => a !== area);
const secondArea = otherAreas[0];
const outside = otherAreas[1];
const input = (title, extra = {}) => ({
  title: `${title} ${stamp}`,
  description: src.description,
  type: src.type,
  area,
  buildingName: "Agent House",
  landmark: "",
  houseNo: "House 7",
  road: `Road ${stamp}`,
  block: "",
  lat: src.location.coordinates[1],
  lng: src.location.coordinates[0],
  bedrooms: src.bedrooms,
  bathrooms: src.bathrooms,
  balconies: src.balconies,
  sizeSqft: src.sizeSqft,
  floor: src.floor,
  totalFloors: src.totalFloors,
  furnishing: src.furnishing,
  rent: 20000,
  advanceMonths: 1,
  serviceCharge: 1000,
  utilityEstimate: 1500,
  gas: src.gas,
  electricity: src.electricity,
  negotiable: false,
  availableFrom: new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10),
  minStayMonths: 12,
  eligibility: src.eligibility,
  petsAllowed: false,
  facilities: src.facilities,
  images: src.images.map((i) => ({ url: i.url, hash: "" })),
  allowCall: true,
  callFrom: "09:00",
  callTo: "21:00",
  ...extra,
});
const fee = (value, payer = "tenant", type = "percent") => ({ type, value, payer, tenantPortion: 50 });
const application = (extra = {}) => ({
  type: "individual",
  displayName: `Test Lettings ${stamp}`,
  tradeLicenceNo: "",
  documents: [],
  officeAddress: "",
  areas: [area, secondArea],
  experienceYears: 3,
  about: "I have been letting family flats in this part of the city for three years.",
  proposedFee: fee(50),
  acceptCode: true,
  ...extra,
});

/** Owner signs in, opens the owner account and answers the newest request on a listing. */
async function owner(phone) {
  const u = await col("users").findOne({ phone });
  const cookie = await sessionFor(u._id);
  await post(cookie, "/api/me/mode", { mode: "landlord" });
  return { id: u._id, cookie };
}
const mandateOf = (listingId) => col("mandates").find({ listing: oid(listingId) }).sort({ createdAt: -1 }).limit(1).next();

/** The automatic checks may hold a test listing for review; approve it so the flow can go on. */
async function ensureLive(listingId) {
  if ((await listing(listingId)).status === "pending") await post(A, `/api/admin/listings/${listingId}`, { action: "approve" });
  return (await listing(listingId)).status;
}

async function sign(cookie, aid, fullName) {
  const code = await post(cookie, `/api/agreements/${aid}/sign`, { step: "code" });
  if (code.status !== 200) return code;
  return post(cookie, `/api/agreements/${aid}/sign`, { step: "sign", code: code.json.devCode, fullName, consent: true });
}

try {
  /* ---------- Applying ---------- */
  ok(goesTo(await page(T, "/agent"), "/"), "not an agent: the agent dashboard is closed");
  ok((await post(T, "/api/me/mode", { mode: "agent" })).status === 403, "not an agent: cannot switch to an agent account");
  ok((await page(null, "/become-agent")).status === 200, "the programme page is public");
  const noNid = await post(UN, "/api/agent-applications", application());
  ok(noNid.status === 409 && /National ID/.test(noNid.json?.error), "apply: a verified National ID is required", noNid.json);
  const tooHigh = await post(AG, "/api/agent-applications", application({ proposedFee: fee(150) }));
  ok(tooHigh.status === 400, "apply: a charge above the limit is refused", tooHigh.json);
  const agency = await post(AG, "/api/agent-applications", application({ type: "agency" }));
  ok(agency.status === 400 && /licence/.test(agency.json?.error), "apply: an agency needs a trade licence", agency.json);
  const applied = await post(AG, "/api/agent-applications", application());
  ok(applied.status === 200 && applied.json.status === "pending", "apply: application sent", applied.json);
  const appId = applied.json.id;
  ok((await post(AG, "/api/agent-applications", application())).status === 409, "apply: only one open application");
  ok((await api(RV, "PATCH", `/api/agent-applications/${appId}`, application())).status === 404, "apply: nobody else can change it");
  ok((await post(AG, `/api/admin/agent-applications/${appId}`, { action: "approve" })).status === 403, "apply: applicants cannot approve themselves");

  const queue = await page(A, "/admin/agent-applications");
  ok(queue.status === 200 && queue.text.includes(`Test Lettings ${stamp}`), "admin: application is in the queue");
  const info = await post(A, `/api/admin/agent-applications/${appId}`, { action: "info", note: "Add your office address." });
  ok(info.status === 200 && info.json.status === "info_requested", "admin: asks for more", info.json);
  const resent = await api(AG, "PATCH", `/api/agent-applications/${appId}`, application({ officeAddress: "House 1, Road 2" }));
  ok(resent.status === 200 && resent.json.status === "pending", "apply: updated and sent back", resent.json);
  const approved = await post(A, `/api/admin/agent-applications/${appId}`, { action: "approve", areas: [area] });
  ok(approved.status === 200, "admin: approves one of the two areas", approved.json);
  ok((await post(A, `/api/admin/agent-applications/${appId}`, { action: "reject", note: "Second admin" })).status === 409, "admin: a second decision is refused");
  const profile = await col("agentprofiles").findOne({ user: agentId });
  ok((await user(agentId)).roles.includes("agent") && profile?.areas.join() === area, "approved: agent role and only the approved area", profile?.areas);
  const sw = await post(AG, "/api/me/mode", { mode: "agent" });
  ok(sw.status === 200 && sw.json.home === "/agent", "approved: switches to the agent account", sw.json);
  ok((await page(AG, "/agent")).status === 200, "approved: dashboard opens");
  const directory = await page(null, `/agents?area=${area}`);
  ok(directory.text.includes(`Test Lettings ${stamp}`), "directory lists the agent in the approved area");

  /* ---------- Listing for an owner ---------- */
  const extra = (phone, f = fee(50)) => ({ agentFee: f, ownerName: "Client Owner", ownerPhone: local(phone) });
  const wrongArea = await post(AG, "/api/listings", { ...input("Outside", { area: outside }), ...extra(ownerPhones[0]) });
  ok(wrongArea.status === 403 && /not approved/.test(wrongArea.json?.error), "listing: refused outside the approved areas", wrongArea.json);
  ok((await post(AG, "/api/listings", { ...input("Greedy"), ...extra(ownerPhones[0], fee(30000, "tenant", "fixed")) })).status === 400, "listing: fixed charge above the limit is refused");
  const own = await post(AG, "/api/listings", { ...input("Own"), ...extra((await user(agentId)).phone) });
  ok(own.status === 400, "listing: an agent cannot name themself as the owner", own.json);
  const made = await post(AG, "/api/listings", { ...input("Agent flat"), ...extra(ownerPhones[0]) });
  ok(made.status === 200 && made.json.status === "awaiting_owner", "listing: waits for the owner", made.json);
  const lid = made.json.id;
  const mid = made.json.mandateId;
  ok((await page(T, `/listings/${lid}`)).status === 404, "listing: hidden before the owner confirms");
  ok((await post(AG, `/api/listings/${lid}/status`, { action: "resume" })).status !== 200, "listing: the agent cannot publish it alone");
  ok((await post(AG, `/api/mandates/${mid}`, { action: "confirm" })).status === 403, "mandate: the agent cannot confirm for the owner");
  await setMode(rivalId, "landlord");
  ok((await post(RV, `/api/mandates/${mid}`, { action: "confirm" })).status === 404, "mandate: a stranger cannot confirm");

  const o1 = await owner(ownerPhones[0]);
  const request = await page(o1.cookie, `/mandates/${mid}`);
  ok(request.status === 200 && request.text.includes(`Test Lettings ${stamp}`), "mandate: owner sees who is asking");
  const confirmed = await post(o1.cookie, `/api/mandates/${mid}`, { action: "confirm" });
  ok(confirmed.status === 200, "mandate: owner confirms", confirmed.json);
  ok((await ensureLive(lid)) === "live", "listing: live after confirmation and checks");

  /* ---------- Contact goes through the agent ---------- */
  const agentUser = await user(agentId);
  const ownerDigits = local(ownerPhones[0]).slice(-8);
  const seen = await page(T, `/listings/${lid}`);
  ok(seen.text.includes(`Test Lettings ${stamp}`), "tenant: listing shows the agent");
  ok(!seen.text.includes("Client Owner") && !seen.text.replace(/[\s-]/g, "").includes(ownerDigits), "tenant: listing page has no owner name or number");
  ok(seen.text.includes("10,000"), "tenant: charge shown in taka before contact");
  const reveal = await post(T, `/api/listings/${lid}/phone`);
  ok(reveal.status === 200 && reveal.json.phone === agentUser.phone, "tenant: phone reveal gives the agent’s number", reveal.json);
  const enquiry = await post(T, `/api/listings/${lid}/contact`, { message: "Is this flat still available?" });
  ok(enquiry.status === 200, "tenant: sends an enquiry", enquiry.json);
  const cid = enquiry.json.conversationId;
  const convo = await col("conversations").findOne({ _id: oid(cid) });
  ok(String(convo.agent) === String(agentId) && convo.feeQuote?.value === 50, "chat: belongs to the agent, with the charge the tenant saw", convo.feeQuote);
  ok((await post(AG, `/api/conversations/${cid}/messages`, { body: "Yes. When would you like to visit?" })).status === 200, "chat: the agent replies");
  ok((await post(o1.cookie, `/api/conversations/${cid}/messages`, { body: "Hello" })).status >= 400, "chat: the owner cannot write in it");
  ok((await page(o1.cookie, `/messages/${cid}`)).status === 404, "chat: the owner cannot read it");
  await setMode(rivalId, "tenant");
  ok((await page(RV, `/messages/${cid}`)).status === 404, "chat: another person cannot read it");
  const numbered = await post(T, `/api/conversations/${cid}/messages`, { body: "My number is 01812-345678" });
  const flagged = await col("messages").findOne({ conversation: oid(cid), body: /01812/ });
  ok(numbered.status === 200 && flagged.flagged === true && flagged.flagReason === "contact", "chat: a phone number is flagged for review");
  const queueMsgs = await page(A, "/admin/messages");
  ok(queueMsgs.text.includes("Phone number in an agent chat"), "admin: sees why it was flagged");
  const dash = await page(o1.cookie, "/dashboard");
  ok(dash.status === 200 && dash.text.includes(`Test Lettings ${stamp}`) && !dash.text.includes("When would you like to visit"), "owner dashboard: progress, not the chat");

  /* ---------- Changing the listing ---------- */
  const raised = await api(AG, "PATCH", `/api/listings/${lid}`, { ...input("Agent flat"), agentFee: fee(80) });
  ok(raised.status === 200 && raised.json.ownerAsked === false, "edit: raising the tenant’s charge does not ask the owner again", raised.json);
  ok((await col("conversations").findOne({ _id: oid(cid) })).feeQuote.value === 50, "edit: the earlier enquiry keeps its charge");
  ok((await api(AG, "PATCH", `/api/listings/${lid}`, { ...input("Agent flat", { area: outside }), agentFee: fee(50) })).status === 403, "edit: cannot move it outside the approved areas");
  const moved = await api(AG, "PATCH", `/api/listings/${lid}`, { ...input("Agent flat", { houseNo: "House 8" }), agentFee: fee(50) });
  ok(moved.status === 200 && moved.json.ownerAsked === true && moved.json.status === "awaiting_owner", "edit: a different address needs the owner again", moved.json);
  ok((await post(o1.cookie, `/api/mandates/${mid}`, { action: "confirm" })).status === 200 && (await ensureLive(lid)) === "live", "edit: owner confirms the change");

  /* ---------- Agreement, charge and receipt ---------- */
  const draft = await post(AG, "/api/agreements", { conversationId: cid });
  ok(draft.status === 200, "agreement: the agent prepares it", draft.json);
  const aid = draft.json.id;
  let a = await col("agreements").findOne({ _id: oid(aid) });
  ok(a.terms.agent?.feeValue === 50 && a.terms.landlordPhone === "" && String(a.landlord) === String(o1.id), "agreement: owner is landlord, agent and quoted charge written in", a.terms.agent);
  ok((await post(o1.cookie, "/api/agreements", { conversationId: cid })).status === 404, "agreement: the owner cannot prepare one from the agent’s chat");
  const { agent: _block, clauses, ...rest } = a.terms;
  const renegotiated = await api(AG, "PATCH", `/api/agreements/${aid}`, { terms: { ...rest, clauses, monthlyRent: 18000, agent: { feeValue: 99 } } });
  a = await col("agreements").findOne({ _id: oid(aid) });
  ok(renegotiated.status === 200 && a.terms.monthlyRent === 18000 && a.terms.agent.feeValue === 50, "agreement: rent can change, the charge rate cannot", renegotiated.json);
  ok((await post(AG, `/api/agreements/${aid}/action`, { action: "send" })).status === 200, "agreement: sent");
  const tView = await page(T, `/agreements/${aid}`);
  ok(tView.status === 200 && !tView.text.replace(/[\s-]/g, "").includes(ownerDigits), "agreement: tenant does not see the owner’s number");
  ok((await post(T, `/api/agreements/${aid}/action`, { action: "accept" })).status === 200, "agreement: tenant accepts");
  ok((await sign(AG, aid, "Client Owner")).status === 403, "agreement: the agent cannot sign");
  const s1 = await sign(o1.cookie, aid, a.terms.landlordName);
  ok(s1.status === 200, "agreement: owner signs", s1.json);
  ok((await col("settlements").countDocuments({ agreement: oid(aid) })) === 0, "charge: nothing is owed on one signature");
  const s2 = await sign(T, aid, a.terms.tenantName);
  ok(s2.status === 200 && s2.json.status === "executed", "agreement: tenant signs", s2.json);
  await sign(T, aid, a.terms.tenantName);
  const charges = await col("settlements").find({ agreement: oid(aid) }).toArray();
  ok(charges.length === 1 && charges[0].amount === 9000 && charges[0].shares.tenant === 9000, "charge: exactly one, 50% of the agreed rent", charges.map((c) => c.amount));
  const sid = String(charges[0]._id);
  ok((await page(RV, `/settlements/${sid}`)).status === 404, "charge: outsiders cannot open it");
  const today = new Date(Date.now() + 6 * 3_600_000).toISOString().slice(0, 10);
  const pay = (cookie, extraBody) => post(cookie, `/api/settlements/${sid}/payments`, { amount: 4000, method: "bkash", reference: "TX123456", paidOn: today, ...extraBody });
  ok((await pay(T, { reference: "" })).status === 400, "charge: bKash needs a transaction number");
  ok((await pay(T, { amount: 9500 })).status === 400, "charge: cannot pay more than is due");
  ok((await pay(T)).status === 200, "charge: tenant reports a payment");
  let s = await col("settlements").findOne({ _id: oid(sid) });
  ok(s.status === "due" && s.payments[0].status === "reported", "charge: waits for the agent");
  const pid = String(s.payments[0]._id);
  ok((await post(T, `/api/settlements/${sid}/payments/${pid}`, { action: "confirm" })).status === 403, "charge: the payer cannot confirm");
  const got = await post(AG, `/api/settlements/${sid}/payments/${pid}`, { action: "confirm" });
  ok(got.status === 200 && got.json.status === "part_paid" && !!got.json.receiptNo, "charge: agent confirms and a receipt is numbered", got.json);
  ok((await page(AG, "/agent/earnings")).text.includes(s.number), "earnings: the charge is listed");
  const dispute = await post(T, `/api/settlements/${sid}/dispute`, { reason: "The agent promised a lower charge." });
  ok(dispute.status === 200, "dispute: tenant opens one", dispute.json);
  ok((await pay(T)).status === 409, "dispute: payments wait");
  ok((await page(A, "/admin/settlements")).text.includes(s.number), "admin: dispute is in the queue");
  ok((await post(A, `/api/admin/settlements/${sid}`, { action: "adjust", tenant: 20000, owner: 0, note: "Too high" })).status === 400, "admin: cannot raise a charge");
  ok((await post(A, `/api/admin/settlements/${sid}`, { action: "adjust", tenant: 3000, owner: 0, note: "Below paid" })).status === 400, "admin: cannot go below what was paid");
  const lowered = await post(A, `/api/admin/settlements/${sid}`, { action: "adjust", tenant: 6000, owner: 0, note: "Agreed to lower it" });
  s = await col("settlements").findOne({ _id: oid(sid) });
  ok(lowered.status === 200 && s.amount === 6000 && s.status === "part_paid", "admin: lowers the charge", lowered.json);
  const rest2 = await post(AG, `/api/settlements/${sid}/payments`, { payer: "tenant", amount: 2000, method: "cash", reference: "", paidOn: today });
  ok(rest2.status === 200 && rest2.json.status === "paid", "charge: agent records the balance and it is paid", rest2.json);
  const home = await page(T, "/my-home");
  ok(home.text.includes(`Test Lettings ${stamp}`) && !home.text.replace(/[\s-]/g, "").includes(ownerDigits), "my home: contact is the agent");

  /* ---------- Owner declines ---------- */
  const second = await post(AG, "/api/listings", { ...input("Declined flat"), ...extra(ownerPhones[1]) });
  const o2 = await owner(ownerPhones[1]);
  const no = await post(o2.cookie, `/api/mandates/${second.json.mandateId}`, { action: "decline", reason: "I did not ask for this", block: true });
  const declined = await listing(second.json.id);
  ok(no.status === 200 && declined.status === "rejected" && declined.moderation.hold === "mandate", "decline: the listing cannot go live", no.json);
  const again = await post(AG, "/api/listings", { ...input("Again"), ...extra(ownerPhones[1]) });
  ok(again.status === 409 && /not to receive/.test(again.json?.error), "decline: a blocking owner gets no more requests", again.json);

  /* ---------- Areas and suspension ---------- */
  const third = await post(AG, "/api/listings", { ...input("Third flat"), ...extra(ownerPhones[2]) });
  const o3 = await owner(ownerPhones[2]);
  await post(o3.cookie, `/api/mandates/${third.json.mandateId}`, { action: "confirm" });
  const tl = third.json.id;
  ok((await ensureLive(tl)) === "live", "third listing is live");
  await col("listings").updateOne({ _id: oid(tl) }, { $set: { viewing: { days: [0, 1, 2, 3, 4, 5, 6], from: "09:00", to: "21:00", slotMinutes: 30 } } });
  const slot = (await api(T2, "GET", `/api/listings/${tl}/slots`)).json.days.flatMap((d) => d.slots.map((x) => x.startsAt))[0];
  const visit = await post(T2, `/api/listings/${tl}/viewings`, { startsAt: slot });
  const v = await col("viewings").findOne({ _id: oid(visit.json.id) });
  ok(visit.status === 200 && String(v.agent) === String(agentId), "viewing: goes to the agent", visit.json);

  await post(A, `/api/admin/agents/${agentId}`, { action: "areas", areas: [secondArea], note: "Moved" });
  const lost = await listing(tl);
  ok(lost.status === "paused" && lost.moderation.hold === "agent", "areas: removing an area pauses its listings", lost.moderation);
  ok((await post(AG, `/api/listings/${tl}/status`, { action: "resume" })).status === 403, "areas: the agent cannot resume it");
  ok((await col("viewings").findOne({ _id: v._id })).status === "cancelled", "areas: its visit is cancelled");
  await post(A, `/api/admin/agents/${agentId}`, { action: "areas", areas: [area], note: "Back" });
  ok((await post(AG, `/api/listings/${tl}/status`, { action: "resume" })).status === 200, "areas: restored area lets the agent resume");

  const slot2 = (await api(T2, "GET", `/api/listings/${tl}/slots`)).json.days.flatMap((d) => d.slots.map((x) => x.startsAt))[1];
  const visit2 = await post(T2, `/api/listings/${tl}/viewings`, { startsAt: slot2 });
  ok((await post(A, `/api/admin/agents/${agentId}`, { action: "suspend", note: "" })).status === 400, "suspend: needs a reason");
  const susp = await post(A, `/api/admin/agents/${agentId}`, { action: "suspend", note: "Complaints from tenants" });
  ok(susp.status === 200, "suspend: done", susp.json);
  const held = await listing(tl);
  ok(held.status === "paused" && held.moderation.hold === "agent", "suspend: no agent listing stays live");
  ok((await col("viewings").countDocuments({ agent: agentId, status: { $in: ["requested", "confirmed"] }, endsAt: { $gt: new Date() } })) === 0, "suspend: no upcoming visit remains", visit2.json);
  ok(!(await user(agentId)).roles.includes("agent"), "suspend: the agent account is taken away");
  ok((await post(AG, "/api/listings", { ...input("Sneaky"), ...extra(ownerPhones[2]) })).status >= 400, "suspend: cannot list");
  ok((await post(AG, "/api/me/mode", { mode: "agent" })).status === 403, "suspend: cannot switch back");
  const adminAgents = await page(A, "/admin/agents");
  ok(adminAgents.status === 200 && adminAgents.text.includes(`Test Lettings ${stamp}`), "admin: agents page");
  ok((await post(A, `/api/admin/agents/${agentId}`, { action: "reinstate", note: "" })).status === 200, "reinstate: done");
  await post(AG, "/api/me/mode", { mode: "agent" });
  ok((await post(AG, `/api/listings/${tl}/status`, { action: "resume" })).status === 200, "reinstate: the agent can resume");

  /* ---------- Owner takes the home back ---------- */
  ok((await api(AG, "DELETE", `/api/listings/${tl}`)).status === 409, "a confirmed listing cannot be deleted by the agent");
  const ended = await post(o3.cookie, `/api/mandates/${third.json.mandateId}`, { action: "end", reason: "I will let it myself" });
  const back = await listing(tl);
  ok(ended.status === 200 && back.agent === null && back.status === "paused", "end: the home returns to the owner, paused", ended.json);
  ok((await api(AG, "PATCH", `/api/listings/${tl}`, { ...input("Third flat"), agentFee: fee(50) })).status >= 400, "end: the agent can no longer edit it");
  const resumed = await post(o3.cookie, `/api/listings/${tl}/status`, { action: "resume" });
  ok(resumed.status === 200, "end: the owner can list it directly", resumed.json);

  /* ---------- Admin records ---------- */
  const log = await page(A, "/admin/activity?type=agent");
  ok(log.text.includes("Approved agent") && log.text.includes("Suspended agent"), "activity log records agent decisions");
  for (const url of ["/admin", "/admin/review", "/admin/listings", "/admin/reports", `/admin/users/${agentId}`, "/admin/users?role=agent"]) {
    ok((await page(A, url)).status === 200, `admin: ${url} opens`);
  }
} catch (e) {
  console.error(e);
  failures++;
} finally {
  const users = [agentId, unverifiedId, rivalId, tenantId, tenant2Id, adminId, ...(await col("users").find({ phone: { $in: ownerPhones } }).map((u) => u._id).toArray())];
  const listings = await col("listings").find({ $or: [{ owner: { $in: users } }, { agent: agentId }] }).map((l) => l._id).toArray();
  const convos = await col("conversations").find({ listing: { $in: listings } }).map((c) => c._id).toArray();
  const agreements = await col("agreements").find({ listing: { $in: listings } }).map((c) => c._id).toArray();
  await col("messages").deleteMany({ conversation: { $in: convos } });
  await col("conversations").deleteMany({ _id: { $in: convos } });
  for (const name of ["viewings", "reports", "mandates", "settlements", "tenancies"]) await col(name).deleteMany({ listing: { $in: listings } });
  await col("agreements").deleteMany({ _id: { $in: agreements } });
  await col("listings").deleteMany({ _id: { $in: listings } });
  await col("agentapplications").deleteMany({ user: { $in: users } });
  await col("agentprofiles").deleteMany({ user: { $in: users } });
  await col("adminactions").deleteMany({ admin: adminId });
  await col("notifications").deleteMany({ user: { $in: users } });
  await col("otps").deleteMany({ phone: { $in: phones } });
  await col("users").deleteMany({ _id: { $in: users } });
  await mongoose.disconnect();
}
console.log(failures ? `\n${failures} FAILED` : "\nALL PASSED");
process.exit(failures ? 1 : 0);
