import type { MetadataRoute } from "next";
import { connectDB } from "@/lib/db";
import { Listing } from "@/lib/models";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const site = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";
  await connectDB();
  const live = await Listing.find({ status: "live" }).select("_id updatedAt").sort({ updatedAt: -1 }).limit(5000).lean();
  return [
    { url: `${site}/`, changeFrequency: "daily", priority: 1 },
    { url: `${site}/search`, changeFrequency: "hourly", priority: 0.9 },
    { url: `${site}/plans`, changeFrequency: "monthly", priority: 0.3 },
    ...live.map((l) => ({ url: `${site}/listings/${l._id}`, lastModified: l.updatedAt as Date, changeFrequency: "weekly" as const, priority: 0.7 })),
  ];
}
