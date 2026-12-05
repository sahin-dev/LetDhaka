import { authed, handler } from "@/lib/api";
import { modeOf, otherMode } from "@/lib/account-mode";
import { Conversation, Notification } from "@/lib/models";

/** Notifications for the account the user is working in; `otherUnread` counts what waits in their other account. */
export const GET = handler(async () => {
  const user = await authed();
  const mode = modeOf(user)!;
  const mine = mode === "admin" ? { user: user._id } : { user: user._id, audience: { $in: [mode, "any"] } };
  const other = mode === "admin" ? null : otherMode(mode);
  // Every message and event also creates a notification, so unread notifications alone count the other account's news.
  const [items, unread, unreadChats, otherUnread] = await Promise.all([
    Notification.find(mine).sort({ createdAt: -1 }).limit(20).lean(),
    Notification.countDocuments({ ...mine, readAt: null }),
    mode === "admin" ? 0 : Conversation.countDocuments(mode === "tenant" ? { tenant: user._id, unreadTenant: { $gt: 0 } } : { landlord: user._id, unreadLandlord: { $gt: 0 } }),
    other ? Notification.countDocuments({ user: user._id, audience: other, readAt: null }) : 0,
  ]);
  return {
    unread,
    unreadChats,
    otherUnread,
    items: items.map((n) => ({
      id: String(n._id),
      title: n.title,
      body: n.body,
      link: n.link,
      read: !!n.readAt,
      createdAt: new Date(n.createdAt).toISOString(),
    })),
  };
});

/** Marks the current account's notifications as read; the other account's stay unread. */
export const POST = handler(async () => {
  const user = await authed();
  const mode = modeOf(user)!;
  const mine = mode === "admin" ? { user: user._id } : { user: user._id, audience: { $in: [mode, "any"] } };
  await Notification.updateMany({ ...mine, readAt: null }, { $set: { readAt: new Date() } });
  return { ok: true };
});
