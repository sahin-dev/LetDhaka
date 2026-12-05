import { createHash } from "node:crypto";
import { authedMember, fail, handler } from "@/lib/api";
import { bucket } from "@/lib/media";

const TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const MAX_BYTES = 5 * 1024 * 1024;

/**
 * Accepts up to 10 images per request (the client compresses them first).
 * `purpose=identity` stores the files as private: only the uploader and admins can open them.
 */
export const POST = handler(async (req) => {
  const user = await authedMember();
  const form = await req.formData().catch(() => null);
  if (!form) fail(400, "Expected a multipart form upload.");
  const files = form!.getAll("files").filter((f): f is File => f instanceof File);
  if (!files.length) fail(400, "No files received.");
  if (files.length > 10) fail(400, "Upload at most 10 photos at a time.");
  const isPrivate = form!.get("purpose") === "identity";

  const b = await bucket();
  const out: { url: string; hash: string; id: string }[] = [];
  for (const file of files) {
    if (!TYPES.has(file.type)) fail(400, `${file.name}: only JPG, PNG or WebP images are allowed.`);
    if (file.size > MAX_BYTES) fail(400, `${file.name}: photos must be under 5 MB.`);
    const buf = Buffer.from(await file.arrayBuffer());
    const hash = createHash("sha256").update(buf).digest("hex");
    const id = await new Promise<string>((resolve, reject) => {
      const stream = b.openUploadStream(file.name || "photo", {
        metadata: { owner: String(user._id), contentType: file.type, hash, private: isPrivate },
      });
      stream.once("error", reject);
      stream.once("finish", () => resolve(String(stream.id)));
      stream.end(buf);
    });
    out.push({ url: `/api/media/${id}`, hash, id });
  }
  return { files: out };
});
