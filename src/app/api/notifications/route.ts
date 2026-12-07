import { authed, handler } from "@/lib/api";
import { memberModes, modeOf } from "@/lib/account-mode";
import { Conversation, Notification } from "@/lib/models";
import { recordsOf } from "@/lib/roles-on-record";

/** Notifications for the account the user is working in; `otherByMode` counts what waits in their other accounts. */
export const GET = handler(async () => {
  const user = await authed();
  const mode = modeOf(user)!;
  const mine = mode === "admin" ? { user: user._id } : { user: user._id, audience: { $in: [mode, "any"] } };
  const others = mode === "admin" ? [] : memberModes(user).filter((m) => m !== mode);
  // Every message and event also creates a notification, so unread notifications alone count the other account's news.
  const [items, unread, unreadChats, byMode] = await Promise.all([
    Notification.find(mine).sort({ createdAt: -1 }).limit(20).lean(),
    Notification.countDocuments({ ...mine, readAt: null }),
    mode === "admin" ? 0 : Conversation.countDocuments({ ...recordsOf(mode, user._id), [mode === "tenant" ? "unreadTenant" : "unreadLandlord"]: { $gt: 0 } }),
    Promise.all(others.map(async (m) => [m, await Notification.countDocuments({ user: user._id, audience: m, readAt: null })] as const)),
  ]);
  return {
    unread,
    unreadChats,
    otherUnread: byMode.reduce((n, [, count]) => n + count, 0),
    otherByMode: Object.fromEntries(byMode),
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
