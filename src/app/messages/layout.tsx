import { requireMember } from "@/lib/auth";
import { Conversation, Listing, User } from "@/lib/models";
import { ConversationList, type ConversationItem } from "./conversation-list";

export default async function MessagesLayout({ children }: LayoutProps<"/messages">) {
  const { user, mode } = await requireMember("/messages");
  // Each account has its own inbox: chats with owners in the tenant account, enquiries in the owner account.
  const convos = await Conversation.find({ [mode]: user._id })
    .sort({ lastMessageAt: -1 })
    .limit(100)
    .lean();

  const listingIds = convos.map((c) => c.listing);
  const userIds = convos.flatMap((c) => [c.tenant, c.landlord]);
  const [listings, users] = await Promise.all([
    Listing.find({ _id: { $in: listingIds } }).select("title images area rent status").lean(),
    User.find({ _id: { $in: userIds } }).select("name agencyName").lean(),
  ]);
  const lMap = new Map(listings.map((l) => [String(l._id), l]));
  const uMap = new Map(users.map((u) => [String(u._id), u]));

  const items: ConversationItem[] = convos.map((c) => {
    const asTenant = String(c.tenant) === String(user._id);
    const other = uMap.get(String(asTenant ? c.landlord : c.tenant));
    const l = lMap.get(String(c.listing));
    return {
      id: String(c._id),
      role: asTenant ? "tenant" : "landlord",
      otherName: other?.agencyName || other?.name || (asTenant ? "Owner" : "Tenant"),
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
      <div className="card grid h-[calc(100dvh-7.5rem)] min-h-[520px] overflow-hidden md:grid-cols-[340px_minmax(0,1fr)]">
        <ConversationList items={items} mode={mode} />
        <div className="min-h-0 min-w-0">{children}</div>
      </div>
    </div>
  );
}
