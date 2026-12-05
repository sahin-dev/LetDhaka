import { z } from "zod";
import { authedAdmin, logAdmin, suspendUser } from "@/lib/admin";
import { assertId, fail, handler, parseBody } from "@/lib/api";
import { Message, User } from "@/lib/models";

const Body = z.object({ action: z.enum(["clear", "suspend"]), note: z.string().trim().max(500).default("") });

/**
 * Decision on a chat message caught by the scam-wording check: a false alarm ("clear"),
 * or a confirmed scam attempt, which suspends the sender.
 */
export const POST = handler(async (req, ctx: RouteContext<"/api/admin/messages/[id]">) => {
  const { id } = await ctx.params;
  const admin = await authedAdmin();
  const { action, note } = await parseBody(req, Body);
  const msg = await Message.findById(assertId(id));
  if (!msg || !msg.flagged) fail(404, "Message not found.");
  if (msg!.flagReview?.at) fail(409, "This message has already been reviewed.");
  if (action === "suspend" && note.length < 3) fail(400, "Record why the sender is suspended.");

  const sender = await User.findById(msg!.sender).select("name phone status").lean();
  const label = sender?.name || sender?.phone || "";
  if (action === "suspend" && sender?.status !== "suspended") {
    await suspendUser(admin, msg!.sender, note, "message.suspend");
  } else {
    // Clearing, or confirming a message from someone who is already suspended.
    await logAdmin(admin, action === "suspend" ? "message.suspend" : "message.clear", { type: "message", id: msg!._id, subject: msg!.sender, label }, note);
  }
  msg!.set("flagReview", { at: new Date(), by: admin._id, outcome: action === "suspend" ? "confirmed" : "cleared" });
  await msg!.save();
  // Other unreviewed flags from the same sender are settled by a suspension too.
  if (action === "suspend") {
    await Message.updateMany({ sender: msg!.sender, flagged: true, "flagReview.at": null }, { $set: { flagReview: { at: new Date(), by: admin._id, outcome: "confirmed" } } });
  }
  return { ok: true };
});
