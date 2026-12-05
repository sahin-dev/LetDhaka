import mongoose from "mongoose";
import { z } from "zod";
import { authedMember, fail, handler, parseBody } from "@/lib/api";
import { encryptNid, isValidNid } from "@/lib/identity";
import { bucket } from "@/lib/media";
import { User } from "@/lib/models";

const Body = z.object({
  fullName: z.string().trim().min(3, "Enter your name as printed on the card").max(80),
  dateOfBirth: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Enter your date of birth"),
  nid: z.string().transform((s) => s.replace(/\D/g, "")),
  documents: z.array(z.string()).min(2, "Add photos of both sides of the card").max(3),
});

/**
 * Submits a National ID for review. Photos must be uploaded first with `purpose=identity`,
 * which stores them privately. An admin compares the photos with the details and approves or rejects.
 */
export const POST = handler(async (req) => {
  const user = await authedMember();
  const body = await parseBody(req, Body);
  if (user.identity?.status === "verified") fail(409, "Your ID is already verified.");
  if (user.identity?.status === "pending") fail(409, "Your ID is already being reviewed.");
  if (!isValidNid(body.nid)) fail(400, "An NID number has 10, 13 or 17 digits.");
  const dob = new Date(`${body.dateOfBirth}T00:00:00Z`);
  const age = (Date.now() - dob.getTime()) / (365.25 * 86_400_000);
  if (!(age >= 18 && age < 110)) fail(400, "You must be at least 18 to verify your ID.");

  // Each photo must be one of this user's private uploads.
  if (body.documents.some((d) => !mongoose.isValidObjectId(d))) fail(400, "Upload the photos again.");
  const b = await bucket();
  const files = await b.find({ _id: { $in: body.documents.map((d) => new mongoose.Types.ObjectId(d)) } }).toArray();
  if (files.length !== body.documents.length || files.some((f) => f.metadata?.owner !== String(user._id) || !f.metadata?.private)) {
    fail(400, "Upload the photos again.");
  }

  await User.updateOne(
    { _id: user._id },
    {
      $set: {
        identity: {
          status: "pending",
          fullName: body.fullName,
          dateOfBirth: body.dateOfBirth,
          nidLast4: body.nid.slice(-4),
          nidEncrypted: encryptNid(body.nid),
          documents: body.documents,
          submittedAt: new Date(),
          reviewedAt: null,
          reviewedBy: null,
          note: "",
        },
      },
    },
  );
  return { ok: true, status: "pending" };
});
