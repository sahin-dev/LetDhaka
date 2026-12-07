"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { MessageCircle } from "lucide-react";
import { cn } from "@/components/ui";
import type { MemberMode } from "@/lib/account-mode";
import { LEAD_STATUS, type LeadStatus } from "@/lib/constants";
import { timeAgo } from "@/lib/format";

export type ConversationItem = {
  id: string;
  role: "tenant" | "landlord";
  otherName: string;
  listingTitle: string;
  image: string | null;
  lastMessage: string;
  lastMessageAt: string;
  unread: number;
  status: string;
};

export function ConversationList({ items, mode }: { items: ConversationItem[]; mode: MemberMode }) {
  const path = usePathname();
  const activeId = path.split("/")[2];
  const shown = items;
  const handling = mode !== "tenant";

  return (
    <aside className={cn("flex min-h-0 flex-col border-r border-ink-100", activeId && "hidden md:flex")}>
      <div className="border-b border-ink-100 px-5 py-4">
        <h1 className="text-lg font-semibold tracking-[-0.01em]">{handling ? "Enquiries" : "Messages"}</h1>
        <p className="mt-0.5 text-[13px] text-ink-500">{mode === "agent" ? "Tenants asking about homes you manage" : handling ? "Tenants asking about your homes" : "Your chats with owners and agents"}</p>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {shown.length === 0 ? (
          <div className="flex flex-col items-center px-6 py-16 text-center text-ink-500">
            <MessageCircle className="mb-3 h-8 w-8 text-ink-300" />
            <p className="text-sm">{handling ? "No enquiries yet. Tenants’ messages about your listings appear here." : "No conversations yet. Send a message from any listing page."}</p>
          </div>
        ) : (
          shown.map((c) => (
            <Link
              key={c.id}
              href={`/messages/${c.id}`}
              className={cn("flex gap-3 border-b border-ink-100/70 px-4 py-3.5 transition", c.id === activeId ? "bg-brand-50/70" : "hover:bg-ink-50")}
            >
              <div className="h-12 w-12 shrink-0 overflow-hidden rounded-xl bg-ink-100">
                {c.image && <img src={c.image} alt="" className="h-full w-full object-cover" />}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline justify-between gap-2">
                  <span className={cn("truncate text-sm", c.unread ? "font-semibold text-ink-900" : "font-semibold text-ink-800")}>{c.otherName}</span>
                  <span className="shrink-0 text-[11px] text-ink-500">{timeAgo(c.lastMessageAt)}</span>
                </div>
                <div className="truncate text-xs text-ink-500">{c.listingTitle}</div>
                <div className="mt-0.5 flex items-center gap-2">
                  <span className={cn("truncate text-[13px]", c.unread ? "font-medium text-ink-900" : "text-ink-500")}>{c.lastMessage}</span>
                  {c.unread > 0 && <span className="ml-auto flex h-5 min-w-5 items-center justify-center rounded-full bg-brand-600 px-1.5 text-[11px] font-semibold text-white">{c.unread}</span>}
                </div>
                {c.role === "landlord" && (
                  <span className="mt-1.5 inline-block rounded-md bg-ink-100 px-1.5 py-0.5 text-[11px] font-medium text-ink-600">
                    Lead · {LEAD_STATUS[c.status as LeadStatus] ?? c.status}
                  </span>
                )}
              </div>
            </Link>
          ))
        )}
      </div>
    </aside>
  );
}
