"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Bell, ChevronDown, Menu, MessageSquare, X } from "lucide-react";
import { Avatar, ButtonLink, cn } from "./ui";
import { AccountToggle } from "./account-switch";
import { MODE_LABEL, type AccountMode, type MemberMode } from "@/lib/account-mode";
import { formatPhone, timeAgo } from "@/lib/format";

type Me = { name: string; phone: string; mode: AccountMode; modes: MemberMode[] } | null;
type NavItem = { href: string; label: string };

const PUBLIC_NAV: NavItem[] = [
  { href: "/search", label: "Search" },
  { href: "/for-you", label: "Matched for you" },
];

/** Each account shows only its own features. */
const NAV: Record<AccountMode, NavItem[]> = {
  tenant: [
    { href: "/search", label: "Search" },
    { href: "/viewings", label: "Viewings" },
    { href: "/messages", label: "Messages" },
    { href: "/my-home", label: "My home" },
  ],
  landlord: [
    { href: "/dashboard", label: "Dashboard" },
    { href: "/viewings", label: "Viewings" },
    { href: "/messages", label: "Enquiries" },
    { href: "/agreements", label: "Agreements" },
  ],
  agent: [
    { href: "/agent", label: "Dashboard" },
    { href: "/agent/listings", label: "Listings" },
    { href: "/messages", label: "Enquiries" },
    { href: "/viewings", label: "Viewings" },
    { href: "/agreements", label: "Agreements" },
  ],
  admin: [{ href: "/admin", label: "Admin console" }],
};

const MENU: Record<AccountMode, { title: string; items: NavItem[] }[]> = {
  tenant: [
    {
      title: "Renting",
      items: [
        { href: "/my-home", label: "My home" },
        { href: "/viewings", label: "Viewings" },
        { href: "/agreements", label: "Agreements" },
        { href: "/saved", label: "Saved homes and searches" },
        { href: "/for-you", label: "Matched for you" },
        { href: "/preferences", label: "Home preferences" },
        { href: "/agents", label: "Find an agent" },
      ],
    },
    {
      title: "Account",
      items: [
        { href: "/account", label: "Profile and verification" },
        { href: "/become-agent", label: "Become an agent" },
        { href: "/plans", label: "ToLet Plus" },
      ],
    },
  ],
  landlord: [
    {
      title: "Letting",
      items: [
        { href: "/dashboard", label: "Dashboard" },
        { href: "/dashboard/listings/new", label: "List a property" },
        { href: "/viewings", label: "Viewings" },
        { href: "/agreements", label: "Agreements" },
        { href: "/agents", label: "Find an agent" },
      ],
    },
    {
      title: "Account",
      items: [
        { href: "/account", label: "Profile and verification" },
        { href: "/become-agent", label: "Become an agent" },
        { href: "/plans", label: "ToLet Plus" },
      ],
    },
  ],
  agent: [
    {
      title: "Agency work",
      items: [
        { href: "/agent", label: "Dashboard" },
        { href: "/agent/listings", label: "Listings" },
        { href: "/agent/listings/new", label: "List a home for an owner" },
        { href: "/agent/clients", label: "Clients and owners" },
        { href: "/viewings", label: "Viewings" },
        { href: "/agreements", label: "Agreements" },
        { href: "/agent/earnings", label: "Charges and earnings" },
      ],
    },
    {
      title: "Account",
      items: [
        { href: "/agent/profile", label: "Agent profile and areas" },
        { href: "/account", label: "Profile and verification" },
      ],
    },
  ],
  admin: [
    { title: "Admin", items: [{ href: "/admin", label: "Admin console" }] },
  ],
};

/** Extra links the mobile drawer shows that the desktop bar already has. */
const MOBILE_EXTRA: Record<AccountMode, NavItem[]> = {
  tenant: [
    { href: "/search", label: "Search homes" },
    { href: "/messages", label: "Messages" },
  ],
  landlord: [{ href: "/messages", label: "Enquiries and messages" }],
  agent: [{ href: "/messages", label: "Enquiries and messages" }],
  admin: [],
};

function useClickOutside<T extends HTMLElement>(
  open: boolean,
  close: () => void,
) {
  const ref = useRef<T>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) =>
      ref.current && !ref.current.contains(e.target as Node) && close();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, close]);
  return ref;
}

const isActive = (path: string, href: string) =>
  path === href || (href !== "/" && href !== "/agent" && path.startsWith(`${href}/`));

export function HeaderNav({ mode }: { mode: AccountMode | null }) {
  const path = usePathname();
  const items = mode ? NAV[mode] : PUBLIC_NAV;
  return (
    <nav
      className="hidden h-full items-stretch gap-6 lg:flex"
      aria-label="Main"
    >
      {items.map((n) => {
        const active = isActive(path, n.href);
        return (
          <Link
            key={n.href}
            href={n.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "relative flex items-center text-sm transition-colors",
              active
                ? "font-medium text-ink-900 after:absolute after:inset-x-0 after:-bottom-px after:h-0.5 after:bg-ink-900"
                : "text-ink-600 hover:text-ink-900",
            )}
          >
            {n.label}
          </Link>
        );
      })}
    </nav>
  );
}

type Notif = {
  id: string;
  title: string;
  body: string;
  link: string;
  read: boolean;
  createdAt: string;
};
type Feed = {
  unread: number;
  unreadChats: number;
  otherUnread: number;
  otherByMode: Partial<Record<MemberMode, number>>;
  items: Notif[];
};

/** Notifications and unread chats for the current account, plus a count of what is waiting in the other one. */
function useFeed(enabled: boolean) {
  const [data, setData] = useState<Feed>({
    unread: 0,
    unreadChats: 0,
    otherUnread: 0,
    otherByMode: {},
    items: [],
  });
  const path = usePathname();
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    const load = () =>
      fetch("/api/notifications")
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => alive && d && setData(d))
        .catch(() => {});
    load();
    const t = setInterval(load, 30_000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [path, enabled]);
  return [data, setData] as const;
}

function NotificationsBell({
  mode,
  feed: [data, setData],
}: {
  mode: AccountMode;
  feed: ReturnType<typeof useFeed>;
}) {
  const [open, setOpen] = useState(false);
  const ref = useClickOutside<HTMLDivElement>(open, () => setOpen(false));

  const toggle = async () => {
    const next = !open;
    setOpen(next);
    if (next && data.unread > 0) {
      await fetch("/api/notifications", { method: "POST" });
      setData((d) => ({ ...d, unread: 0 }));
    }
  };

  const iconBtn =
    "relative flex h-9 w-9 items-center justify-center rounded-lg text-ink-600 transition-colors hover:bg-ink-100 hover:text-ink-900";
  return (
    <>
      {mode !== "admin" && (
        <Link
          href="/messages"
          className={cn(iconBtn, "hidden sm:flex")}
          aria-label={`Messages${data.unreadChats ? `, ${data.unreadChats} unread` : ""}`}
        >
          <MessageSquare className="h-[18px] w-[18px]" strokeWidth={1.75} />
          {data.unreadChats > 0 && (
            <span className="num absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-brand-700 px-1 text-[10px] font-semibold text-white">
              {data.unreadChats}
            </span>
          )}
        </Link>
      )}
      <div className="relative" ref={ref}>
        <button
          onClick={toggle}
          className={iconBtn}
          aria-label={`Notifications${data.unread ? `, ${data.unread} unread` : ""}`}
          aria-expanded={open}
        >
          <Bell className="h-[18px] w-[18px]" strokeWidth={1.75} />
          {data.unread > 0 && (
            <span className="absolute right-2 top-2 h-2 w-2 rounded-full bg-red-500 ring-2 ring-ink-50" />
          )}
        </button>
        {open && (
          <div className="absolute right-0 top-11 w-[22rem] max-w-[calc(100vw-2rem)] animate-fade-in overflow-hidden rounded-xl border border-ink-200 bg-white shadow-lift">
            <div className="flex items-center justify-between border-b border-ink-100 px-4 py-3">
              <span className="text-sm font-semibold text-ink-900">
                Notifications
              </span>
              <span className="text-xs text-ink-500">
                {MODE_LABEL[mode]} account
              </span>
            </div>
            <div className="max-h-[26rem] overflow-y-auto">
              {data.items.length === 0 ? (
                <p className="px-4 py-12 text-center text-sm text-ink-500">
                  Nothing new.
                </p>
              ) : (
                data.items.map((n) => {
                  const inner = (
                    <>
                      <span
                        className={cn(
                          "mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full",
                          n.read ? "bg-transparent" : "bg-brand-600",
                        )}
                      />
                      <span className="min-w-0">
                        <span className="block text-sm text-ink-900">
                          {n.title}
                        </span>
                        {n.body && (
                          <span className="mt-0.5 line-clamp-2 block text-[13px] text-ink-500">
                            {n.body}
                          </span>
                        )}
                        <span className="mt-1 block text-xs text-ink-500">
                          {timeAgo(n.createdAt)}
                        </span>
                      </span>
                    </>
                  );
                  return n.link ? (
                    <Link
                      key={n.id}
                      href={n.link}
                      onClick={() => setOpen(false)}
                      className="flex gap-3 border-b border-ink-100 px-4 py-3 transition-colors last:border-0 hover:bg-ink-50"
                    >
                      {inner}
                    </Link>
                  ) : (
                    <div
                      key={n.id}
                      className="flex gap-3 border-b border-ink-100 px-4 py-3 last:border-0"
                    >
                      {inner}
                    </div>
                  );
                })
              )}
            </div>
            {mode !== "admin" && data.otherUnread > 0 && (
              <p className="border-t border-ink-100 bg-ink-50 px-4 py-2.5 text-[13px] text-ink-600">
                {Object.entries(data.otherByMode ?? {})
                  .filter(([, n]) => n > 0)
                  .map(([m, n]) => `${n} new in your ${MODE_LABEL[m as MemberMode].toLowerCase()} account`)
                  .join(", ")}
                . Switch from the account menu to see{" "}
                {data.otherUnread === 1 ? "it" : "them"}.
              </p>
            )}
          </div>
        )}
      </div>
    </>
  );
}

function useLogout() {
  const router = useRouter();
  return async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/");
    router.refresh();
  };
}

/** The account card at the top of the menu: who is signed in, which account, and the switch. */
function AccountHead({
  me,
  unread,
  onSwitch,
}: {
  me: NonNullable<Me>;
  unread: Feed["otherByMode"];
  onSwitch?: () => void;
}) {
  return (
    <div className="border-b border-ink-100 px-4 py-3">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="truncate text-sm font-semibold text-ink-900">
            {me.name || "Your account"}
          </div>
          <div className="num text-xs text-ink-500">
            {formatPhone(me.phone)}
          </div>
        </div>
        {me.mode === "admin" && <ModePill mode="admin" />}
      </div>
      {me.mode === "admin" ? (
        <p className="mt-2 text-xs leading-relaxed text-ink-500">
          Admin accounts are for moderation only and cannot switch to a tenant
          or owner account.
        </p>
      ) : (
        <div className="mt-3">
          <AccountToggle
            mode={me.mode}
            modes={me.modes}
            unread={unread ?? {}}
            onDone={onSwitch}
          />
        </div>
      )}
    </div>
  );
}

export function ModePill({
  mode,
  className,
}: {
  mode: AccountMode;
  className?: string;
}) {
  const tone =
    mode === "admin"
      ? "bg-ink-900 text-white"
      : mode === "landlord"
        ? "bg-brand-50 text-brand-800 ring-1 ring-brand-200"
        : mode === "agent"
          ? "bg-blue-50 text-blue-800 ring-1 ring-blue-200"
          : "bg-ink-100 text-ink-700";
  return (
    <span
      className={cn(
        "inline-flex h-6 items-center rounded-full px-2.5 text-xs font-medium",
        tone,
        className,
      )}
    >
      {MODE_LABEL[mode]}
    </span>
  );
}

function UserMenu({
  me,
  otherUnread,
  unread,
}: {
  me: NonNullable<Me>;
  otherUnread: number;
  unread: Feed["otherByMode"];
}) {
  const [open, setOpen] = useState(false);
  const ref = useClickOutside<HTMLDivElement>(open, () => setOpen(false));
  const logout = useLogout();
  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => setOpen((o) => !o)}
        className="relative flex items-center gap-1 rounded-full p-0.5 pr-1.5 transition-colors hover:bg-ink-100"
        aria-expanded={open}
        aria-label={`Account menu, ${MODE_LABEL[me.mode].toLowerCase()} account${otherUnread ? `, ${otherUnread} new in your other account` : ""}`}
      >
        <Avatar name={me.name || "U"} className="h-8 w-8 text-xs" />
        {otherUnread > 0 && (
          <span className="absolute left-6 top-0 h-2.5 w-2.5 rounded-full bg-brand-600 ring-2 ring-ink-50" />
        )}
        <ChevronDown className="h-3.5 w-3.5 text-ink-500" />
      </button>
      {open && (
        <div className="absolute right-0 top-11 w-72 animate-fade-in overflow-hidden rounded-xl border border-ink-200 bg-white shadow-lift">
          <AccountHead
            me={me}
            unread={unread}
            onSwitch={() => setOpen(false)}
          />
          <div className="max-h-[70vh] overflow-y-auto py-1">
            {MENU[me.mode].map((g) => (
              <div key={g.title} className="py-1">
                <div className="px-4 pb-1 pt-1.5 text-[11px] font-medium uppercase tracking-wider text-ink-500">
                  {g.title}
                </div>
                {g.items.map((i) => (
                  <Link
                    key={i.href}
                    href={i.href}
                    onClick={() => setOpen(false)}
                    className="block px-4 py-1.5 text-sm text-ink-700 transition-colors hover:bg-ink-50 hover:text-ink-900"
                  >
                    {i.label}
                  </Link>
                ))}
              </div>
            ))}
          </div>
          <div className="border-t border-ink-100 py-1">
            <button
              onClick={logout}
              className="block w-full px-4 py-2 text-left text-sm text-ink-700 transition-colors hover:bg-ink-50 hover:text-ink-900"
            >
              Log out
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export function HeaderActions({ me }: { me: Me }) {
  const [mobile, setMobile] = useState(false);
  const path = usePathname();
  const logout = useLogout();
  const feed = useFeed(!!me);
  const otherUnread = me && me.mode !== "admin" ? feed[0].otherUnread : 0;
  // Guests see the owner call to action; tenant accounts reach it through the account switch.
  const showListCta = !me || me.mode === "landlord" || me.mode === "agent";
  const listHref = me?.mode === "agent" ? "/agent/listings/new" : "/dashboard/listings/new";

  useEffect(() => {
    document.body.style.overflow = mobile ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [mobile]);

  return (
    <div className="ml-auto flex items-center gap-1 sm:gap-2">
      {showListCta && (
        <span className="hidden md:block">
          <ButtonLink
            href={listHref}
            variant={me ? "primary" : "secondary"}
            size="sm"
          >
            List a property
          </ButtonLink>
        </span>
      )}
      {me ? (
        <>
          <NotificationsBell mode={me.mode} feed={feed} />
          <span className="hidden lg:block">
            <UserMenu me={me} otherUnread={otherUnread} unread={feed[0].otherByMode} />
          </span>
        </>
      ) : (
        <ButtonLink
          href={`/login?next=${encodeURIComponent(path)}`}
          variant="dark"
          size="sm"
        >
          Log in
        </ButtonLink>
      )}
      <button
        className="relative flex h-9 w-9 items-center justify-center rounded-lg text-ink-700 hover:bg-ink-100 lg:hidden"
        onClick={() => setMobile(true)}
        aria-label="Open menu"
      >
        <Menu className="h-5 w-5" strokeWidth={1.75} />
        {otherUnread > 0 && (
          <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-brand-600 ring-2 ring-ink-50" />
        )}
      </button>

      {/* Portalled to <body>: the sticky header's backdrop blur would otherwise clip a fixed drawer to the header's height. */}
      {mobile &&
        createPortal(
          <div
            className="fixed inset-0 z-50 lg:hidden"
            role="dialog"
            aria-modal
            aria-label="Menu"
          >
            <div
              className="absolute inset-0 bg-ink-950/30"
              onClick={() => setMobile(false)}
            />
            <div
              className="absolute inset-y-0 right-0 flex w-[19rem] max-w-[88vw] animate-fade-in flex-col bg-white shadow-lift"
              onClick={(e) =>
                (e.target as HTMLElement).closest("a") && setMobile(false)
              }
            >
              <div className="flex h-[60px] shrink-0 items-center justify-between border-b border-ink-100 px-4">
                <span className="text-sm font-semibold text-ink-900">Menu</span>
                <button
                  className="flex h-9 w-9 items-center justify-center rounded-lg hover:bg-ink-100"
                  onClick={() => setMobile(false)}
                  aria-label="Close menu"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              {me && (
                <AccountHead
                  me={me}
                  unread={feed[0].otherByMode}
                  onSwitch={() => setMobile(false)}
                />
              )}
              <nav className="flex-1 overflow-y-auto py-2">
                {me
                  ? MENU[me.mode].map((g, gi) => (
                      <div key={g.title} className="py-1.5">
                        <div className="px-4 pb-1 text-[11px] font-medium uppercase tracking-wider text-ink-500">
                          {g.title}
                        </div>
                        {(gi === 0
                          ? [...MOBILE_EXTRA[me.mode], ...g.items]
                          : g.items
                        ).map((i) => (
                          <Link
                            key={i.href}
                            href={i.href}
                            className={cn(
                              "block px-4 py-2.5 text-[15px]",
                              isActive(path, i.href)
                                ? "font-medium text-ink-900"
                                : "text-ink-700",
                            )}
                          >
                            {i.label}
                          </Link>
                        ))}
                      </div>
                    ))
                  : PUBLIC_NAV.map((n) => (
                      <Link
                        key={n.href}
                        href={n.href}
                        className="block px-4 py-2.5 text-[15px] text-ink-700"
                      >
                        {n.label}
                      </Link>
                    ))}
              </nav>
              <div className="space-y-2 border-t border-ink-100 p-4">
                {showListCta && (
                  <ButtonLink
                    href={listHref}
                    variant="dark"
                    className="w-full"
                  >
                    List a property
                  </ButtonLink>
                )}
                {me && (
                  <button
                    onClick={logout}
                    className="h-10 w-full rounded-lg text-sm text-ink-600 hover:bg-ink-50"
                  >
                    Log out
                  </button>
                )}
              </div>
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
