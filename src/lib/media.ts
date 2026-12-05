import "server-only";
import mongoose from "mongoose";
import { connectDB } from "./db";

/** Listing photos live in MongoDB GridFS, so the MVP needs no separate object storage. Swap for S3/R2 at scale. */
export async function bucket() {
  await connectDB();
  return new mongoose.mongo.GridFSBucket(mongoose.connection.db!, { bucketName: "media" });
}
