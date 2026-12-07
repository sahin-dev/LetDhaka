import type { Metadata } from "next";
import Link from "next/link";
import { Badge, EmptyState, Notice } from "@/components/ui";
import { FLAGGED_OPEN, pageOf, type AdminSearchParams } from "@/lib/admin";
import { requireAdmin } from "@/lib/auth";
import { ADMIN_SLA_HOURS, SCAM_PATTERNS } from "@/lib/constants";
import { formatPhone, timeAgo } from "@/lib/format";
import { Conversation, Listing, Message, User } from "@/lib/models";
import { MessageActions } from "../actions";
import { AdminHeader, Age, Pager } from "../admin-ui";

export const metadata: Metadata = { title: "Flagged messages" };

/** Wraps the words that triggered the check, so the reviewer sees why it was flagged. */
function Highlighted({ text }: { text: string }) {
  const ranges: [number, number][] = [];
  for (const re of SCAM_PATTERNS) {
    const m = new RegExp(re.source, re.flags.includes("g") ? re.flags : `${re.flags}g`);
    for (const hit of text.matchAll(m)) ranges.push([hit.index!, hit.index! + hit[0].length]);
  }
  ranges.sort((a, b) => a[0] - b[0]);
  const out: React.ReactNode[] = [];
  let at = 0;
  for (const [s, e] of ranges) {
    if (s < at) continue;
    out.push(text.slice(at, s), <mark key={s} className="rounded bg-amber-100 px-0.5 text-amber-950">{text.slice(s, e)}</mark>);
    at = e;
  }
  out.push(text.slice(at));
  return <>{out}</>;
}

export default async function FlaggedMessages({ searchParams }: { searchParams: AdminSearchParams }) {
  await requireAdmin();
  const { page, skip, limit } = pageOf(await searchParams);
  const [messages, total] = await Promise.all([
    Message.find(FLAGGED_OPEN).sort({ createdAt: 1 }).skip(skip).limit(limit).select("conversation sender body createdAt flagReason").lean(),
    Message.countDocuments(FLAGGED_OPEN),
  ]);
  const convos = await Conversation.find({ _id: { $in: messages.map((m) => m.conversation) } }).select("listing tenant landlord agent").lean();
  const cMap = new Map(convos.map((c) => [String(c._id), c]));
  const [listings, people, priorFlags] = await Promise.all([
    Listing.find({ _id: { $in: convos.map((c) => c.listing) } }).select("title").lean(),
    User.find({ _id: { $in: convos.flatMap((c) => [c.tenant, c.agent ?? c.landlord]) } }).select("name phone status").lean(),
    Message.aggregate<{ _id: unknown; n: number }>([
      { $match: { flagged: true, sender: { $in: messages.map((m) => m.sender) } } },
      { $group: { _id: "$sender", n: { $sum: 1 } } },
    ]),
  ]);
  const lMap = new Map(listings.map((l) => [String(l._id), l.title]));
  const pMap = new Map(people.map((p) => [String(p._id), p]));
  const flagCount = new Map(priorFlags.map((f) => [String(f._id), f.n]));

  return (
    <>
      <AdminHeader
        title="Flagged messages"
        subtitle={`Chat messages that matched advance-fee scam wording, such as asking for bKash or a booking fee before a visit (the recipient saw a warning), and phone numbers shared in chats with an agent (nobody was warned). Target: ${ADMIN_SLA_HOURS.messages} hours.`}
      />
      <Notice className="mt-5" tone="neutral">
        Only the flagged message is shown, not the rest of the conversation. Suspending the sender signs them out, pauses their listings and cancels their upcoming viewings.
      </Notice>
      {messages.length === 0 ? (
        <EmptyState className="mt-6" title="No flagged messages" />
      ) : (
        <ul className="mt-5 space-y-3">
          {messages.map((m) => {
            const c = cMap.get(String(m.conversation));
            const sender = pMap.get(String(m.sender));
            // The other side of a chat is the agent where there is one, otherwise the owner.
            const handler = c ? (c.agent ?? c.landlord) : null;
            const fromHandler = !!handler && String(handler) === String(m.sender);
            const recipient = c ? pMap.get(String(fromHandler ? c.tenant : handler)) : null;
            const senderRole = !fromHandler ? "tenant" : c?.agent ? "agent" : "owner";
            const contact = m.flagReason === "contact";
            const flags = flagCount.get(String(m.sender)) ?? 1;
            return (
              <li key={String(m._id)} className="card flex flex-col gap-5 p-5 lg:flex-row">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-ink-500">
                    <Age since={m.createdAt} slaHours={ADMIN_SLA_HOURS.messages} />
                    <span>sent {timeAgo(m.createdAt)}</span>
                    <Badge tone={contact ? "neutral" : "amber"}>{contact ? "Phone number in an agent chat" : "Scam wording"}</Badge>
                  </div>
                  <blockquote className="mt-3 whitespace-pre-wrap rounded-lg border-l-4 border-amber-300 bg-amber-50/50 px-4 py-3 text-[15px] leading-relaxed text-ink-900">
                    <Highlighted text={m.body} />
                  </blockquote>
                  <div className="mt-3 text-[13px] text-ink-600">
                    From{" "}
                    <Link href={`/admin/users/${m.sender}`} className="font-medium text-ink-900 hover:underline">
                      {sender?.name || "Unnamed"}
                    </Link>{" "}
                    ({senderRole}, {sender ? formatPhone(sender.phone) : "?"})
                    {sender?.status === "suspended" && <span className="font-medium text-red-700"> · already suspended</span>}
                    {flags > 1 && <span className="font-medium text-red-700"> · {flags} flagged messages in total</span>}
                    <br />
                    To {recipient?.name || "a member"} about{" "}
                    {c ? (
                      <Link href={`/listings/${c.listing}`} target="_blank" className="hover:underline">
                        {lMap.get(String(c.listing)) ?? "a deleted listing"}
                      </Link>
                    ) : (
                      "a deleted conversation"
                    )}
                  </div>
                </div>
                <MessageActions messageId={String(m._id)} sender={sender?.name || "the sender"} />
              </li>
            );
          })}
        </ul>
      )}
      <Pager page={page} total={total} basePath="/admin/messages" params={{}} />
    </>
  );
}
