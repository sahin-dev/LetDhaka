// End-to-end check: rent ledger and receipts, income-year statement, police information form, landmark, legal notices.
// Usage: node tests/e2e/rent.mjs   (dev server on :3000, local MongoDB on :27027)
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
    headers: { "content-type": "application/json", origin: B, ...(cookie ? { cookie } : {}), ...headers },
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

const stamp = String(Date.now()).slice(-7);
const mk = async (phone, name, roles = ["tenant"]) =>
  (await col("users").insertOne({ phone, name, roles, activeRole: roles.includes("landlord") ? "landlord" : "tenant", status: "active", favourites: [], phoneReveals: [], phoneVerifiedAt: new Date(), identity: { status: "none", documents: [] }, createdAt: new Date(), updatedAt: new Date() })).insertedId;
const ownerId = await mk(`+88015${stamp}7`, "Owner Rent", ["tenant", "landlord"]);
const tenantId = await mk(`+88016${stamp}7`, "Tenant Rent");
const strangerId = await mk(`+88016${stamp}8`, "Stranger");
const [O, T, S] = await Promise.all([ownerId, tenantId, strangerId].map(sessionFor));

const today = new Date(Date.now() + 6 * 3_600_000).toISOString().slice(0, 10);
const monthsAgo = (n) => {
  const [y, m] = today.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 - n, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
};
const start = `${monthsAgo(3)}-01`;

const src = await col("listings").findOne({ status: "live", agent: null });
const { _id: _x, ...clone } = src;
const listingId = (await col("listings").insertOne({ ...clone, owner: ownerId, title: `Rent test ${stamp}`, status: "rented", landmark: "Behind the DCC market" })).insertedId;
const agreementId = (
  await col("agreements").insertOne({
    number: `TLD-TEST-${stamp}`,
    listing: listingId,
    landlord: ownerId,
    tenant: tenantId,
    conversation: null,
    status: "executed",
    revision: 1,
    terms: { landlordName: "Owner Rent", tenantName: "Tenant Rent", propertyAddress: "House 9, Road 4, Banani, Dhaka", monthlyRent: 25000, serviceCharge: 3000 },
    signatures: [],
    events: [],
    createdAt: new Date(),
    updatedAt: new Date(),
  })
).insertedId;
const tenancyId = (
  await col("tenancies").insertOne({
    agreement: agreementId,
    listing: listingId,
    landlord: ownerId,
    tenant: tenantId,
    status: "active",
    startDate: start,
    endDate: `${Number(start.slice(0, 4)) + 1}${start.slice(4)}`,
    monthlyRent: 25000,
    serviceCharge: 3000,
    rentDueDay: 5,
    noticeMonths: 2,
    notice: { by: null, givenAt: null, moveOutDate: "", reason: "" },
    policeForm: { sealed: "", submittedAt: null, filedOn: "", thana: "" },
    events: [],
    createdAt: new Date(),
    updatedAt: new Date(),
  })
).insertedId;
const base = `/api/tenancies/${tenancyId}`;
const pay = (period, extra = {}) => ({ period, rent: 25000, serviceCharge: 3000, method: "bkash", reference: "BK1TEST", paidOn: today, ...extra });

try {
  /* ---------- Tenant reports, owner confirms ---------- */
  const noRef = await api(T, "POST", `${base}/payments`, pay(monthsAgo(3), { reference: "" }));
  ok(noRef.status === 400 && /transaction ID/.test(noRef.json?.error), "tenant must give a bKash transaction ID", noRef.json);
  const r1 = await api(T, "POST", `${base}/payments`, pay(monthsAgo(3)));
  ok(r1.status === 200 && r1.json.status === "reported" && !r1.json.receiptNo, "tenant reports a payment, no receipt yet", r1.json);
  const selfConfirm = await api(T, "PATCH", `${base}/payments/${r1.json.id}`, { action: "confirm" });
  ok(selfConfirm.status === 403, "tenant cannot confirm their own payment", selfConfirm.status);
  const dash = await page(O, "/dashboard");
  ok(dash.text.includes("says they paid"), "owner dashboard lists the reported payment");
  const c1 = await api(O, "PATCH", `${base}/payments/${r1.json.id}`, { action: "confirm" });
  const year = today.slice(0, 4);
  ok(c1.status === 200 && c1.json.receiptNo === `${year}/0001`, "owner confirms → receipt 0001 in this year's book", c1.json);
  const again = await api(O, "PATCH", `${base}/payments/${r1.json.id}`, { action: "confirm" });
  ok(again.status === 409, "a receipt cannot be issued twice", again.status);

  /* ---------- Owner records directly ---------- */
  const r2 = await api(O, "POST", `${base}/payments`, pay(monthsAgo(2), { method: "cash", reference: "" }));
  ok(r2.status === 200 && r2.json.status === "confirmed" && r2.json.receiptNo === `${year}/0002`, "owner records cash → receipt 0002 issued at once", r2.json);
  const part = await api(O, "POST", `${base}/payments`, pay(monthsAgo(1), { rent: 10000, serviceCharge: 0, method: "cash", reference: "" }));
  ok(part.status === 200 && part.json.receiptNo === `${year}/0003`, "part payment gets the next number", part.json);

  /* ---------- Rejection and validation ---------- */
  const r3 = await api(T, "POST", `${base}/payments`, pay(monthsAgo(0)));
  const rej = await api(O, "PATCH", `${base}/payments/${r3.json.id}`, { action: "reject", note: "No bKash payment with this ID reached me" });
  ok(rej.status === 200 && rej.json.status === "rejected", "owner marks a payment as not received", rej.json);
  const future = await api(O, "POST", `${base}/payments`, pay(monthsAgo(0), { paidOn: "2099-01-01" }));
  ok(future.status === 400, "payment date cannot be in the future", future.json);
  const early = await api(O, "POST", `${base}/payments`, pay(monthsAgo(6)));
  ok(early.status === 400 && /before the tenancy/.test(early.json?.error), "cannot record a month before the tenancy", early.json);
  const stranger = await api(S, "POST", `${base}/payments`, pay(monthsAgo(1)));
  ok(stranger.status === 404, "a stranger cannot record a payment", stranger.status);
  const evil = await api(T, "POST", `${base}/payments`, pay(monthsAgo(1)), { origin: "https://evil.example" });
  ok(evil.status === 403, "cross-site payment request is blocked", evil.status);

  /* ---------- Pages ---------- */
  const tp = await page(T, `/tenancies/${tenancyId}`);
  ok(tp.status === 200 && tp.text.includes("Rent and receipts") && tp.text.includes(`No. ${year}/0001`), "tenant sees the ledger with receipt numbers", tp.status);
  ok(tp.text.includes("short"), "ledger shows the part-paid month as short");
  ok(tp.text.includes("Payments marked as not received"), "ledger lists the rejected payment");
  const op = await page(O, `/tenancies/${tenancyId}`);
  ok(op.status === 200 && op.text.includes("Record a payment"), "owner sees Record a payment", op.status);
  const sp = await page(S, `/tenancies/${tenancyId}`);
  ok(sp.status === 404, "a stranger gets 404 for the tenancy", sp.status);

  const receipt = await page(T, `/tenancies/${tenancyId}/receipts/${r1.json.id}`);
  ok(receipt.status === 200 && receipt.text.includes("ভাড়া প্রাপ্তির রশিদ") && receipt.text.includes("Twenty-eight thousand taka only"), "bilingual receipt with amount in words", receipt.status);
  ok(receipt.text.includes("section 13"), "receipt cites section 13 of the Rent Control Act");
  const sReceipt = await page(S, `/tenancies/${tenancyId}/receipts/${r1.json.id}`);
  ok(sReceipt.status === 404, "a stranger cannot open a receipt", sReceipt.status);
  const rejReceipt = await page(T, `/tenancies/${tenancyId}/receipts/${r3.json.id}`);
  ok(rejReceipt.status === 404, "a rejected payment has no receipt page", rejReceipt.status);

  const m3 = monthsAgo(3);
  const iyStart = Number(m3.slice(5)) >= 7 ? Number(m3.slice(0, 4)) : Number(m3.slice(0, 4)) - 1;
  const st = await page(O, `/tenancies/${tenancyId}/statement?year=${iyStart}`);
  ok(st.status === 200 && st.text.includes(`income year ${iyStart}–${String(iyStart + 1).slice(2)}`) && st.text.includes(`${year}/0001`), "income-year statement lists the receipts", st.status);

  /* ---------- Police information form ---------- */
  const early2 = await api(O, "PATCH", `${base}/police-form`, { thana: "Banani", filedOn: today });
  ok(early2.status === 409, "owner cannot record filing before the tenant fills the form", early2.status);
  const mh = await page(T, "/my-home");
  ok(mh.text.includes("tenant information form for the police"), "My home prompts the tenant to fill in the form");
  const form = {
    fullName: "Tenant Rent",
    fatherName: "Abdul Karim",
    motherName: "",
    dateOfBirth: "1993-02-11",
    maritalStatus: "married",
    occupation: "Accountant",
    workplace: "Motijheel",
    permanentAddress: "Village Charpara, Post Kaliganj, Gazipur",
    nid: "",
    passportNo: "",
    email: "",
    emergency: { name: "Rahela Begum", relation: "Mother", phone: "01700000009", address: "Gazipur" },
    members: [{ name: "Sadia", age: 29, relation: "Wife", occupation: "Teacher", phone: "" }],
    houseHelp: null,
    driver: null,
    previousLandlord: { name: "Mr Haque", phone: "", address: "Mirpur 10" },
    leavingReason: "Closer to work",
  };
  const noId = await api(T, "PUT", `${base}/police-form`, form);
  ok(noId.status === 400 && /NID/.test(noId.json?.error), "form needs an NID or passport number", noId.json);
  const badNid = await api(T, "PUT", `${base}/police-form`, { ...form, nid: "12345" });
  ok(badNid.status === 400, "a malformed NID is refused", badNid.json);
  const ownerFills = await api(O, "PUT", `${base}/police-form`, { ...form, nid: "1234567890" });
  ok(ownerFills.status === 403, "only the tenant fills in the form", ownerFills.status);
  const saved = await api(T, "PUT", `${base}/police-form`, { ...form, nid: "1234567890" });
  ok(saved.status === 200, "tenant submits the form", saved.json);
  const raw = await col("tenancies").findOne({ _id: tenancyId });
  ok(raw.policeForm.sealed && !raw.policeForm.sealed.includes("Abdul") && !raw.policeForm.sealed.includes("1234567890"), "form is stored encrypted");
  const pfOwner = await page(O, `/tenancies/${tenancyId}/police-form`);
  ok(pfOwner.status === 200 && pfOwner.text.includes("Abdul Karim") && pfOwner.text.includes("1234567890") && pfOwner.text.includes("ভাড়াটিয়া তথ্য ফরম"), "owner sees the printable bilingual form", pfOwner.status);
  const pfStranger = await page(S, `/tenancies/${tenancyId}/police-form`);
  ok(pfStranger.status === 404 && !pfStranger.text.includes("Abdul Karim"), "a stranger cannot open the form", pfStranger.status);
  const dash2 = await page(O, "/dashboard");
  ok(dash2.text.includes("information form at the thana"), "owner dashboard asks them to file the form");
  const filed = await api(O, "PATCH", `${base}/police-form`, { thana: "Banani", filedOn: today });
  ok(filed.status === 200, "owner records the filing", filed.json);
  const upd = await api(T, "PUT", `${base}/police-form`, { ...form, nid: "1234567890", members: [] });
  const after = await col("tenancies").findOne({ _id: tenancyId });
  ok(upd.status === 200 && after.policeForm.filedOn === "" && after.policeForm.thana === "Banani", "updating after filing asks the owner to file again", after.policeForm);

  /* ---------- Landmark and legal notices ---------- */
  await col("listings").updateOne({ _id: listingId }, { $set: { status: "live" } });
  const lp = await page(null, `/listings/${listingId}`);
  ok(lp.status === 200 && lp.text.includes("Near Behind the DCC market"), "listing page shows the landmark", lp.status);
  await page(null, "/");
  const seeded = await col("rentpayments").countDocuments({ tenancy: { $ne: tenancyId } });
  ok(seeded > 0, "demo receipts were seeded for running demo tenancies", seeded);
} finally {
  await col("rentpayments").deleteMany({ tenancy: tenancyId });
  await col("counters").deleteMany({ key: new RegExp(`^receipt:${ownerId}:`) });
  await col("tenancies").deleteOne({ _id: tenancyId });
  await col("agreements").deleteOne({ _id: agreementId });
  await col("listings").deleteOne({ _id: listingId });
  await col("notifications").deleteMany({ user: { $in: [ownerId, tenantId, strangerId] } });
  await col("users").deleteMany({ _id: { $in: [ownerId, tenantId, strangerId] } });
  await mongoose.disconnect();
}
console.log(failures ? `\n${failures} FAILED` : "\nALL PASSED");
process.exit(failures ? 1 : 0);
