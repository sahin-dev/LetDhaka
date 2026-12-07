import { createHash } from "node:crypto";
import { authedMember, fail, handler } from "@/lib/api";
import { bucket } from "@/lib/media";
import { rateLimit } from "@/lib/rate-limit";

const MAX_BYTES = 5 * 1024 * 1024;

/** The real format, read from the first bytes: the type the browser declares cannot be trusted. */
function sniff(buf: Buffer) {
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg";
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (buf.toString("latin1", 0, 4) === "RIFF" && buf.toString("latin1", 8, 12) === "WEBP") return "image/webp";
  return null;
}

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

  await rateLimit(`upload:${user._id}`, 120, 3600, files.length);

  const b = await bucket();
  const out: { url: string; hash: string; id: string }[] = [];
  for (const file of files) {
    if (file.size > MAX_BYTES) fail(400, `${file.name}: photos must be under 5 MB.`);
    const buf = Buffer.from(await file.arrayBuffer());
    const contentType = sniff(buf);
    if (!contentType) fail(400, `${file.name}: only JPG, PNG or WebP images are allowed.`);
    const hash = createHash("sha256").update(buf).digest("hex");
    const id = await new Promise<string>((resolve, reject) => {
      const stream = b.openUploadStream(file.name || "photo", {
        metadata: { owner: String(user._id), contentType, hash, private: isPrivate },
      });
      stream.once("error", reject);
      stream.once("finish", () => resolve(String(stream.id)));
      stream.end(buf);
    });
    out.push({ url: `/api/media/${id}`, hash, id });
  }
  return { files: out };
});
