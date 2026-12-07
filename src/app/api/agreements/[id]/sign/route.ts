import { randomInt } from "node:crypto";
import { z } from "zod";
import { authed, fail, handler, parseBody } from "@/lib/api";
import { clientIp, loadAgreementFor } from "@/lib/agreement-access";
import { computeSeal, hashTerms, type SignatureRecord } from "@/lib/agreements";
import { agreementEvent } from "@/lib/conversations";
import { Notification, Otp } from "@/lib/models";
import { assertListingFree, startTenancy } from "@/lib/tenancy";
import { consumeOtp, hashOtp } from "@/lib/otp";
import { isSmsDevMode, sendSms } from "@/lib/sms";

const Body = z.discriminatedUnion("step", [
  z.object({ step: z.literal("code") }),
  z.object({
    step: z.literal("sign"),
    code: z.string().regex(/^\d{6}$/, "Enter the 6-digit code"),
    fullName: z.string().trim().min(2).max(80),
    consent: z.literal(true, { message: "Tick the box to confirm you agree" }),
  }),
]);

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();

/**
 * Electronic signature: the signer types their name as written in the agreement and confirms with
 * a one-time code sent to their verified phone. The signature records the content hash they signed.
 */
export const POST = handler(async (req, ctx: RouteContext<"/api/agreements/[id]/sign">) => {
  const { id } = await ctx.params;
  const user = await authed();
  const body = await parseBody(req, Body);
  const { a, role: side } = await loadAgreementFor(id, user);
  if (side === "agent") fail(403, "Only the owner and the tenant sign the agreement.");
  const role = side as "landlord" | "tenant";
  if (a.status !== "signing") fail(409, "This agreement is not ready to sign.");
  if (a.signatures.some((s: { party: string }) => s.party === role)) fail(409, "You have already signed.");
  if (hashTerms(a.terms ?? {}) !== a.contentHash) fail(409, "The agreement text does not match what was accepted. Signing is blocked; contact support.");
  const purpose = `agreement:${a._id}`;
  const busy = await assertListingFree(a.listing, a.terms?.startDate ?? "");
  if (busy) fail(409, busy);

  if (body.step === "code") {
    const recent = await Otp.countDocuments({ phone: user.phone, createdAt: { $gt: new Date(Date.now() - 3_600_000) } });
    // Rate limit applies in production only, so testing locally never gets locked out.
    if (process.env.NODE_ENV === "production" && recent >= 5) fail(429, "Too many codes requested. Please try again in an hour.");
    const code = String(randomInt(100000, 1000000));
    await Otp.create({ phone: user.phone, purpose, codeHash: hashOtp(user.phone, code), expiresAt: new Date(Date.now() + 5 * 60_000) });
    await sendSms(user.phone, `Your code to sign rental agreement ${a.number} on ToLet Dhaka is ${code}. Only enter it if you agree to sign.`);
    return { ok: true, ...(isSmsDevMode() && process.env.NODE_ENV !== "production" ? { devCode: code } : {}) };
  }

  const expectedName = role === "landlord" ? a.terms?.landlordName : a.terms?.tenantName;
  if (norm(body.fullName) !== norm(expectedName ?? "")) fail(400, `Type your name exactly as it appears in the agreement: ${expectedName}`);

  await consumeOtp(user.phone, purpose, body.code);

  const now = new Date();
  a.signatures.push({
    party: role,
    user: user._id,
    name: expectedName!,
    phone: user.phone,
    signedAt: now,
    ip: clientIp(req),
    userAgent: (req.headers.get("user-agent") ?? "").slice(0, 300),
    contentHash: a.contentHash,
    method: "sms_otp",
  });
  a.events.push({ at: now, by: user._id, action: "signed", note: role });

  const executed = a.signatures.length === 2;
  if (executed) {
    const seal = computeSeal({
      number: a.number,
      listing: a.listing,
      landlord: a.landlord,
      tenant: a.tenant,
      contentHash: a.contentHash,
      signatures: a.signatures.map((s: { toObject: () => SignatureRecord }) => s.toObject()),
    });
    a.seal = { ...seal, at: now };
    a.status = "executed";
    a.events.push({ at: now, by: null, action: "sealed", note: `Seal ${seal.hash}` });
  }
  await a.save();

  const link = `/agreements/${a._id}`;
  if (executed) {
    // The home is now rented: record the tenancy and take the listing off the market.
    await startTenancy(a);
    await agreementEvent(a, { id: user._id, role }, `Signed agreement ${a.number}. It is signed by both parties and the home is now rented.`, "Your rental agreement is signed by both parties");
    await Notification.create({ user: user._id, audience: role, kind: "agreement", title: `Agreement ${a.number} is complete`, body: "Download a copy for your records.", link });
  } else {
    await agreementEvent(a, { id: user._id, role }, `Signed agreement ${a.number}. Waiting for the other signature.`, "An agreement is waiting for a signature");
  }
  return { ok: true, status: a.status };
});
