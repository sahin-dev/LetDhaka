import { notFound } from "next/navigation";
import { isValidObjectId } from "mongoose";
import { requireSide, requireUser } from "@/lib/auth";
import { PartyCard } from "@/components/party-card";
import { formatDateTime } from "@/lib/format";
import { Agreement, Conversation, Listing, Message, User, Viewing } from "@/lib/models";
import { partyProfile } from "@/lib/people";
import { trustViewFor } from "@/lib/trust";
import { ChatThread } from "./chat-thread";

export default async function ThreadPage({ params }: PageProps<"/messages/[id]">) {
  const { id } = await params;
  const user = await requireUser(`/messages/${id}`);
  if (!isValidObjectId(id)) notFound();
  const c = await Conversation.findById(id).lean();
  if (!c) notFound();
  const asTenant = String(c.tenant) === String(user._id);
  if (!asTenant && String(c.landlord) !== String(user._id)) notFound();
  requireSide(user, asTenant ? "tenant" : "landlord", `/messages/${id}`);

  const [listing, other, messages, viewing, agreement, tenantTrust, otherProfile] = await Promise.all([
    Listing.findById(c.listing).select("title images rent area status houseNo road buildingName").lean(),
    User.findById(asTenant ? c.landlord : c.tenant).select("name agencyName createdAt").lean(),
    Message.find({ conversation: c._id }).sort({ createdAt: 1 }).limit(500).lean(),
    Viewing.findOne({ conversation: c._id, status: { $in: ["requested", "confirmed"] }, endsAt: { $gt: new Date() } })
      .sort({ startsAt: 1 })
      .lean(),
    Agreement.findOne({ conversation: c._id, status: { $nin: asTenant ? ["cancelled", "draft"] : ["cancelled"] } }).sort({ createdAt: -1 }).select("number status").lean(),
    asTenant ? null : trustViewFor(user._id, c.tenant, "tenant"),
    partyProfile(asTenant ? c.landlord : c.tenant, asTenant ? "landlord" : "tenant"),
  ]);
  const otherName = other?.agencyName || other?.name || (asTenant ? "Owner" : "Tenant");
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
      trust={otherProfile ? <PartyCard profile={otherProfile} role={asTenant ? "landlord" : "tenant"} trust={tenantTrust} /> : null}
      verified={otherProfile ? { phone: otherProfile.phoneVerified, id: otherProfile.identity === "verified" } : null}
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
        flagged: m.flagged,
        kind: (m.kind ?? "text") as "text" | "system",
        createdAt: new Date(m.createdAt).toISOString(),
      }))}
    />
  );
}
