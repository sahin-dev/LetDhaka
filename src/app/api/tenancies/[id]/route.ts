import { z } from "zod";
import { assertId, assertMode, authed, fail, handler, parseBody } from "@/lib/api";
import { postEvent } from "@/lib/conversations";
import { formatLongDate } from "@/lib/format";
import { Agreement, Listing, Notification, Tenancy } from "@/lib/models";
import { addMonthsYmd, todayYmd } from "@/lib/tenancy";

const ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a date");
const Body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("give_notice"), moveOutDate: ymd, reason: z.string().trim().max(500).default(""), acceptShort: z.boolean().default(false) }),
  z.object({ action: z.literal("withdraw_notice") }),
  z.object({ action: z.literal("end") }),
]);

const long = (d: string) => formatLongDate(`${d}T06:00:00Z`);

/**
 * active ──give_notice──▶ notice ──end (on/after move-out)──▶ ended
 *            ◀─withdraw_notice─┘
 * Either party may give notice. Ending is confirmed by either party once the move-out date
 * (or the end of the fixed term) has arrived.
 */
export const POST = handler(async (req, ctx: RouteContext<"/api/tenancies/[id]">) => {
  const { id } = await ctx.params;
  const user = await authed();
  const body = await parseBody(req, Body);
  const t = await Tenancy.findById(assertId(id));
  if (!t) fail(404, "Tenancy not found.");
  const tenancy = t!;
  const role: "landlord" | "tenant" | null =
    String(tenancy.landlord) === String(user._id) ? "landlord" : String(tenancy.tenant) === String(user._id) ? "tenant" : null;
  if (!role) fail(404, "Tenancy not found.");
  assertMode(user, role!);

  const today = todayYmd();
  const agreement = await Agreement.findById(tenancy.agreement).select("conversation number").lean();
  const listing = await Listing.findById(tenancy.listing).select("title status").lean();
  const actor = { id: user._id, role: role! };
  const other = role === "tenant" ? tenancy.landlord : tenancy.tenant;
  const tell = async (text: string, title: string, link: string) => {
    // With an agent the chat is the agent's, so the other party to the tenancy is told directly.
    if (agreement?.conversation && !tenancy.agent) await postEvent(agreement.conversation, actor, text, { kind: "tenancy", title, link });
    else await Notification.create({ user: other, audience: role === "tenant" ? "landlord" : "tenant", kind: "tenancy", title, body: text, link });
  };
  const otherLink = role === "tenant" ? "/dashboard#tenancies" : "/my-home";

  switch (body.action) {
    case "give_notice": {
      if (tenancy.status !== "active") fail(409, tenancy.status === "notice" ? "Notice has already been given." : "This tenancy has ended.");
      if (body.moveOutDate < today) fail(400, "The move-out date cannot be in the past.");
      if (body.moveOutDate > addMonthsYmd(today, 12)) fail(400, "Choose a move-out date within the next 12 months.");
      const earliest = addMonthsYmd(today, tenancy.noticeMonths);
      const short = body.moveOutDate < earliest;
      if (short && !body.acceptShort) {
        fail(400, `Your agreement asks for ${tenancy.noticeMonths} ${tenancy.noticeMonths === 1 ? "month’s" : "months’"} notice, so the earliest date is ${long(earliest)}. Confirm that you understand to choose an earlier date.`);
      }
      tenancy.status = "notice";
      tenancy.notice = { by: role!, givenAt: new Date(), moveOutDate: body.moveOutDate, reason: body.reason };
      tenancy.events.push({ at: new Date(), by: user._id, action: "notice", note: `${body.moveOutDate}${short ? " (shorter than the agreed notice)" : ""}${body.reason ? `: ${body.reason}` : ""}` });
      await tenancy.save();
      await tell(
        `Gave notice to end the tenancy of “${listing?.title ?? "the home"}”. Move-out date: ${long(body.moveOutDate)}${short ? " (shorter than the agreed notice period)" : ""}${body.reason ? `. Reason: ${body.reason}` : ""}`,
        role === "tenant" ? "Your tenant has given notice" : "Your landlord has given notice",
        otherLink,
      );
      break;
    }
    case "withdraw_notice": {
      if (tenancy.status !== "notice") fail(409, "There is no notice to withdraw.");
      if (tenancy.notice?.by !== role) fail(403, "Only the person who gave notice can withdraw it.");
      if (listing?.status === "live") fail(409, "The home has already been relisted. Ask the owner to pause the listing first.");
      tenancy.status = "active";
      tenancy.events.push({ at: new Date(), by: user._id, action: "notice_withdrawn", note: "" });
      tenancy.notice = { by: null, givenAt: null, moveOutDate: "", reason: "" };
      await tenancy.save();
      await tell(`Withdrew the notice. The tenancy continues as before.`, "Notice withdrawn", otherLink);
      break;
    }
    case "end": {
      if (tenancy.status === "ended") fail(409, "This tenancy has already ended.");
      const due = tenancy.status === "notice" ? tenancy.notice?.moveOutDate ?? "" : tenancy.endDate;
      if (!due || due > today) fail(409, `You can confirm the move-out from ${long(due || tenancy.endDate)}.`);
      tenancy.status = "ended";
      tenancy.endedAt = new Date();
      tenancy.events.push({ at: new Date(), by: user._id, action: "ended", note: "" });
      await tenancy.save();
      await tell(`Confirmed the move-out. The tenancy has ended.`, "The tenancy has ended", otherLink);
      await Notification.create({
        user: tenancy.landlord,
        audience: "landlord",
        kind: "tenancy",
        title: "Your home is free again",
        body: `Relist “${listing?.title ?? "your home"}” to find the next tenant.`,
        link: "/dashboard",
      });
      break;
    }
  }
  return { ok: true, status: tenancy.status };
});
