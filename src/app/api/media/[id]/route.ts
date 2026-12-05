import mongoose from "mongoose";
import { getCurrentUser, isAdmin } from "@/lib/auth";
import { bucket } from "@/lib/media";

export async function GET(_req: Request, ctx: RouteContext<"/api/media/[id]">) {
  const { id } = await ctx.params;
  if (!mongoose.isValidObjectId(id)) return new Response("Not found", { status: 404 });
  const b = await bucket();
  const _id = new mongoose.Types.ObjectId(id);
  const file = await b.find({ _id }).next();
  if (!file) return new Response("Not found", { status: 404 });

  // Identity documents: only the person who uploaded them and admins.
  const isPrivate = !!file.metadata?.private;
  if (isPrivate) {
    const user = await getCurrentUser();
    if (!user || (String(user._id) !== file.metadata?.owner && !isAdmin(user))) return new Response("Not found", { status: 404 });
  }

  const chunks: Buffer[] = [];
  for await (const chunk of b.openDownloadStream(_id)) chunks.push(chunk as Buffer);
  return new Response(new Uint8Array(Buffer.concat(chunks)), {
    headers: {
      "Content-Type": (file.metadata?.contentType as string) ?? "image/jpeg",
      "Cache-Control": isPrivate ? "private, no-store" : "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
