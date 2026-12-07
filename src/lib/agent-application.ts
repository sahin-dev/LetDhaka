import "server-only";
import mongoose from "mongoose";
import { z } from "zod";
import { assertFee, maxFeePercent } from "./agents";
import { fail } from "./api";
import { AREA_BY_SLUG } from "./areas";
import { AGENT_MAX_AREAS, AGENT_REAPPLY_DAYS, AGENT_TYPES, type AgentType } from "./constants";
import { formatDate } from "./format";
import { bucket } from "./media";
import { AgentApplication, AgentProfile, type UserDoc } from "./models";
import { AgentFeeInput } from "./validation";

export const areaList = z
  .array(z.string().refine((s) => AREA_BY_SLUG.has(s), "Unknown area"))
  .min(1, "Choose at least one area")
  .max(AGENT_MAX_AREAS, `Choose up to ${AGENT_MAX_AREAS} areas`)
  .transform((a) => [...new Set(a)]);

export const ApplicationInput = z.object({
  type: z.enum(Object.keys(AGENT_TYPES) as [AgentType, ...AgentType[]]),
  displayName: z.string().trim().min(3, "Enter the name tenants will see").max(80),
  tradeLicenceNo: z.string().trim().max(60).default(""),
  documents: z.array(z.string().regex(/^[a-f0-9]{24}$/)).max(5).default([]),
  officeAddress: z.string().trim().max(200).default(""),
  areas: areaList,
  experienceYears: z.number().int().min(0).max(60),
  about: z.string().trim().min(30, "Tell us about your work in at least 30 characters").max(1000),
  proposedFee: AgentFeeInput,
  acceptCode: z.literal(true, { message: "Accept the agent rules to continue" }),
});

/** Why this person cannot submit an application right now, or null. */
export async function applyBlocker(user: UserDoc) {
  if (!user.phoneVerifiedAt) return "Verify your mobile number by logging in with a code first.";
  if (user.identity?.status !== "verified") return "Your National ID has to be verified before you can apply.";
  const profile = await AgentProfile.findOne({ user: user._id }).select("status statusAt").lean();
  if (profile?.status === "active") return "You are already an approved agent.";
  if (profile?.status === "suspended") return "Your agent account is suspended. Contact support.";
  const since = new Date(Date.now() - AGENT_REAPPLY_DAYS * 86_400_000);
  const rejected = await AgentApplication.findOne({ user: user._id, status: "rejected", reviewedAt: { $gt: since } })
    .sort({ reviewedAt: -1 })
    .select("reviewedAt")
    .lean();
  const refusedAt = rejected?.reviewedAt ?? (profile?.status === "revoked" && profile.statusAt && profile.statusAt > since ? profile.statusAt : null);
  if (refusedAt) return `You can apply again from ${formatDate(new Date(refusedAt.getTime() + AGENT_REAPPLY_DAYS * 86_400_000))}.`;
  return null;
}

/** Checks beyond the shape of the form: licence for agencies, the charge, and ownership of the documents. */
export async function checkApplication(user: UserDoc, v: z.infer<typeof ApplicationInput>) {
  if (v.type === "agency") {
    if (v.tradeLicenceNo.length < 4) fail(400, "Agencies need a trade licence number.");
    if (!v.documents.length) fail(400, "Agencies need a photo of the trade licence.");
    if (v.officeAddress.length < 5) fail(400, "Agencies need an office address.");
  }
  // A percentage is checked here; a fixed charge is checked against each home's rent when it is listed.
  if (v.proposedFee.type === "percent") {
    if (v.proposedFee.value > maxFeePercent()) fail(400, `The charge cannot be more than ${maxFeePercent()}% of one month's rent.`);
    assertFee(v.proposedFee, 10_000);
  }
  if (v.documents.length) {
    const b = await bucket();
    const files = await b.find({ _id: { $in: v.documents.map((d) => new mongoose.Types.ObjectId(d)) } }).toArray();
    if (files.length !== new Set(v.documents).size || files.some((f) => f.metadata?.owner !== String(user._id) || !f.metadata?.private)) {
      fail(400, "Upload the documents again.");
    }
  }
  const { acceptCode, ...fields } = v;
  void acceptCode;
  return fields;
}
