import { notFound } from "next/navigation";
import { isValidObjectId } from "mongoose";
import { requireSide, requireUser } from "@/lib/auth";
import { AgentCard } from "@/components/agent-card";
import { PartyCard } from "@/components/party-card";
import { publicAgent } from "@/lib/agent-public";
import { feeRate, payerText, plainFee } from "@/lib/fees";
import { formatDate, formatDateTime } from "@/lib/format";
import { Agreement, Conversation, Listing, Message, User, Viewing } from "@/lib/models";
import { partyProfile } from "@/lib/people";
import { managerOf, modeForSide, sameId, sideOf } from "@/lib/roles-on-record";
import { trustViewFor } from "@/lib/trust";
import { ChatThread } from "./chat-thread";

export default async function ThreadPage({ params }: PageProps<"/messages/[id]">) {
  const { id } = await params;
  const user = await requireUser(`/messages/${id}`);
  if (!isValidObjectId(id)) notFound();
  const c = await Conversation.findById(id).lean();
  if (!c) notFound();
  // In a chat run by an agent, the "landlord" side is the agent; the owner has no access.
  const side = sideOf(c, user._id);
  if (!side) notFound();
  const asTenant = side === "tenant";
  requireSide(user, modeForSide(c, side), `/messages/${id}`);
  const otherId = asTenant ? managerOf(c) : c.tenant;

  const [listing, other, messages, viewing, agreement, tenantTrust, otherProfile, agent] = await Promise.all([
    Listing.findById(c.listing).select("title images rent area status agent houseNo road buildingName").lean(),
    User.findById(otherId).select("name createdAt").lean(),
    Message.find({ conversation: c._id }).sort({ createdAt: 1 }).limit(500).lean(),
    Viewing.findOne({ conversation: c._id, status: { $in: ["requested", "confirmed"] }, endsAt: { $gt: new Date() } })
      .sort({ startsAt: 1 })
      .lean(),
    Agreement.findOne({ conversation: c._id, status: { $nin: asTenant ? ["cancelled", "draft"] : ["cancelled"] } }).sort({ createdAt: -1 }).select("number status").lean(),
    // Private reviews are for owners deciding whom to rent to; agents do not see them.
    asTenant || c.agent ? null : trustViewFor(user._id, c.tenant, "tenant"),
    asTenant && c.agent ? null : partyProfile(otherId, asTenant ? "landlord" : "tenant"),
    c.agent ? publicAgent(c.agent) : null,
  ]);
  const otherName = (asTenant ? agent?.name : null) || other?.name || (asTenant ? (c.agent ? "Agent" : "Owner") : "Tenant");
  // False once the home has moved to someone else: nothing new can be arranged from this chat.
  const current = !!listing && sameId(listing.agent ?? c.landlord, c.agent ?? c.landlord);
  const quote = plainFee(c.feeQuote);
  const unreadKey = asTenant ? "unreadTenant" : "unreadLandlord";
  if (c[unreadKey] > 0) await Conversation.updateOne({ _id: c._id }, { $set: { [unreadKey]: 0 } });

  return (
    <ChatThread
      key={id}
      conversationId={id}
      role={asTenant ? "tenant" : "landlord"}
      otherName={otherName}
      userName={user.name}
      viewing={
        viewing
          ? { when: formatDateTime(viewing.startsAt), status: viewing.status as "requested" | "confirmed", waitingOn: viewing.proposedBy === "tenant" ? "landlord" : "tenant" }
          : null
      }
      agreement={agreement ? { id: String(agreement._id), number: agreement.number, status: agreement.status as never } : null}
      trust={
        asTenant && agent ? <AgentCard agent={agent} /> : otherProfile ? <PartyCard profile={otherProfile} role={asTenant ? "landlord" : "tenant"} trust={tenantTrust} /> : null
      }
      verified={otherProfile ? { phone: otherProfile.phoneVerified, id: otherProfile.identity === "verified" } : asTenant && agent ? { phone: true, id: agent.identity === "verified" } : null}
      agented={!!c.agent}
      current={current}
      charge={quote ? `Agent’s charge quoted to this tenant on ${formatDate((c as unknown as { createdAt: Date }).createdAt)}: ${feeRate(quote)}, ${payerText(quote)}. Due only after the agreement is signed.` : null}
      status={c.status}
      lead={{
        householdType: c.leadForm?.householdType ?? "",
        members: c.leadForm?.members ?? null,
        occupation: c.leadForm?.occupation ?? "",
        moveIn: c.leadForm?.moveIn ? new Date(c.leadForm.moveIn).toISOString() : null,
      }}
      listing={
        listing
          ? {
              id: String(listing._id),
              title: listing.title,
              image: listing.images?.[0]?.url?.replace("w=1400", "w=300") ?? null,
              rent: listing.rent,
              status: listing.status,
              address: [listing.buildingName, listing.houseNo, listing.road].filter(Boolean).join(", "),
            }
          : null
      }
      initial={messages.map((m) => ({
        id: String(m._id),
        body: m.body,
        mine: String(m.sender) === String(user._id),
        flagged: m.flagged && m.flagReason !== "contact",
        kind: (m.kind ?? "text") as "text" | "system",
        createdAt: new Date(m.createdAt).toISOString(),
      }))}
    />
  );
}
