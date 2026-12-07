"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Briefcase, Building2, ClipboardCheck, Flag, HandCoins, History, IdCard, LayoutDashboard, MessageSquareWarning, Star, UserCheck, Users, type LucideIcon } from "lucide-react";
import { cn } from "@/components/ui";

type Count = { count: number; overdue: number };
export type NavCounts = { review: Count; reports: Count; identity: Count; messages: Count; agents: Count; disputes: Count };

type Item = { href: string; label: string; icon: LucideIcon; queue?: keyof NavCounts };
const GROUPS: { label: string | null; items: Item[] }[] = [
  { label: null, items: [{ href: "/admin", label: "Overview", icon: LayoutDashboard }] },
  {
    label: "Queues",
    items: [
      { href: "/admin/review", label: "Listing review", icon: ClipboardCheck, queue: "review" },
      { href: "/admin/reports", label: "Reports", icon: Flag, queue: "reports" },
      { href: "/admin/identity", label: "ID checks", icon: IdCard, queue: "identity" },
      { href: "/admin/messages", label: "Flagged messages", icon: MessageSquareWarning, queue: "messages" },
      { href: "/admin/agent-applications", label: "Agent applications", icon: UserCheck, queue: "agents" },
      { href: "/admin/settlements", label: "Agent charges", icon: HandCoins, queue: "disputes" },
    ],
  },
  {
    label: "Manage",
    items: [
      { href: "/admin/listings", label: "Listings", icon: Building2 },
      { href: "/admin/users", label: "Users", icon: Users },
      { href: "/admin/agents", label: "Agents", icon: Briefcase },
      { href: "/admin/reviews", label: "Reviews", icon: Star },
    ],
  },
  { label: "Records", items: [{ href: "/admin/activity", label: "Activity log", icon: History }] },
];

export function AdminNav({ counts }: { counts: NavCounts }) {
  const path = usePathname();
  const active = (href: string) => (href === "/admin" ? path === "/admin" : path === href || path.startsWith(`${href}/`));
  const items = GROUPS.flatMap((g) => g.items);

  const badge = (queue?: keyof NavCounts) => {
    const c = queue ? counts[queue] : null;
    if (!c?.count) return null;
    return (
      <span
        className={cn("num ml-auto min-w-5 rounded-full px-1.5 text-center text-[11px] font-semibold leading-5", c.overdue ? "bg-red-600 text-white" : "bg-ink-200 text-ink-700")}
        title={c.overdue ? `${c.overdue} past the response target` : undefined}
      >
        {c.count > 99 ? "99+" : c.count}
      </span>
    );
  };

  return (
    <>
      {/* Phones and tablets: one scrolling row. */}
      <nav aria-label="Admin sections" className="-mx-4 overflow-x-auto border-b border-ink-200 px-4 pb-3 sm:-mx-6 sm:px-6 lg:hidden">
        <ul className="flex w-max gap-1.5">
          {items.map((it) => (
            <li key={it.href}>
              <Link
                href={it.href}
                aria-current={active(it.href) ? "page" : undefined}
                className={cn(
                  "flex h-9 items-center gap-2 rounded-full border px-3 text-[13px] font-medium",
                  active(it.href) ? "border-ink-900 bg-ink-900 text-white" : "border-ink-200 bg-white text-ink-700 hover:border-ink-400",
                )}
              >
                <it.icon className="h-4 w-4" />
                {it.label}
                {badge(it.queue)}
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      {/* Desktop: grouped sidebar. */}
      <nav aria-label="Admin sections" className="sticky top-24 hidden self-start lg:block">
        {GROUPS.map((g, i) => (
          <div key={i} className={i ? "mt-5" : ""}>
            {g.label && <div className="eyebrow mb-1.5 px-3">{g.label}</div>}
            <ul className="space-y-0.5">
              {g.items.map((it) => (
                <li key={it.href}>
                  <Link
                    href={it.href}
                    aria-current={active(it.href) ? "page" : undefined}
                    className={cn(
                      "flex h-9 items-center gap-2.5 rounded-lg px-3 text-sm font-medium transition-colors",
                      active(it.href) ? "bg-white text-ink-900 shadow-card ring-1 ring-ink-200" : "text-ink-600 hover:bg-ink-100 hover:text-ink-900",
                    )}
                  >
                    <it.icon className={cn("h-4 w-4", active(it.href) ? "text-brand-700" : "text-ink-400")} />
                    {it.label}
                    {badge(it.queue)}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>
    </>
  );
}
