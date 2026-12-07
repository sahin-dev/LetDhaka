import { requireMember } from "@/lib/auth";
import { AgentProfile, Conversation, Listing, User } from "@/lib/models";
import { managerOf, recordsOf, sameId } from "@/lib/roles-on-record";
import { ConversationList, type ConversationItem } from "./conversation-list";

export default async function MessagesLayout({ children }: LayoutProps<"/messages">) {
  const { user, mode } = await requireMember("/messages");
  // Each account has its own inbox: a tenant's chats, an owner's enquiries, an agent's enquiries.
  const convos = await Conversation.find(recordsOf(mode, user._id))
    .sort({ lastMessageAt: -1 })
    .limit(100)
    .lean();

  const listingIds = convos.map((c) => c.listing);
  const userIds = convos.flatMap((c) => [c.tenant, managerOf(c)]);
  const [listings, users, agents] = await Promise.all([
    Listing.find({ _id: { $in: listingIds } }).select("title images area rent status").lean(),
    User.find({ _id: { $in: userIds } }).select("name").lean(),
    AgentProfile.find({ user: { $in: convos.map((c) => c.agent).filter(Boolean) } }).select("user displayName").lean(),
  ]);
  const agentNames = new Map(agents.map((a) => [String(a.user), a.displayName]));
  const lMap = new Map(listings.map((l) => [String(l._id), l]));
  const uMap = new Map(users.map((u) => [String(u._id), u]));

  const items: ConversationItem[] = convos.map((c) => {
    const asTenant = sameId(c.tenant, user._id);
    const other = uMap.get(String(asTenant ? managerOf(c) : c.tenant));
    const l = lMap.get(String(c.listing));
    return {
      id: String(c._id),
      role: asTenant ? "tenant" : "landlord",
      otherName: (asTenant && c.agent ? agentNames.get(String(c.agent)) : null) || other?.name || (asTenant ? (c.agent ? "Agent" : "Owner") : "Tenant"),
      listingTitle: l?.title ?? "Listing removed",
      image: l?.images?.[0]?.url?.replace("w=1400", "w=200") ?? null,
      lastMessage: c.lastMessage,
      lastMessageAt: new Date(c.lastMessageAt).toISOString(),
      unread: asTenant ? c.unreadTenant : c.unreadLandlord,
      status: c.status,
    };
  });

  return (
    <div className="container-page py-6">
      <div className="card grid h-[calc(100dvh-7.5rem)] min-h-[520px] grid-cols-[minmax(0,1fr)] overflow-hidden md:grid-cols-[340px_minmax(0,1fr)]">
        <ConversationList items={items} mode={mode} />
        <div className="min-h-0 min-w-0">{children}</div>
      </div>
    </div>
  );
}
