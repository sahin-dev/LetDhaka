import Link from "next/link";
import { BadgeCheck } from "lucide-react";
import type { PublicAgent } from "@/lib/agent-public";
import { AGENT_TYPES } from "@/lib/constants";
import { formatMonth } from "@/lib/format";
import { Avatar, Badge, cn } from "./ui";

/** An approved agent: who they are, what ToLet Dhaka checked, and where they work. */
export function AgentCard({ agent, linked = true, className }: { agent: PublicAgent; linked?: boolean; className?: string }) {
  return (
    <div className={cn("rounded-xl border border-ink-200 bg-white p-4", className)}>
      <div className="flex items-start gap-3">
        <Avatar name={agent.name} className="h-10 w-10" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-ink-900">{agent.name}</span>
            {agent.active ? <Badge tone="blue">Approved agent</Badge> : <Badge tone="amber">Not active</Badge>}
          </div>
          <div className="text-[13px] text-ink-500">
            {AGENT_TYPES[agent.type]} · approved {formatMonth(agent.approvedAt)}
            {agent.personName && agent.personName !== agent.name ? ` · ${agent.personName}` : ""}
          </div>
          <ul className="mt-3 space-y-1.5 text-[13px] text-ink-800">
            {agent.identity === "verified" && (
              <li className="flex items-center gap-2">
                <BadgeCheck className="h-4 w-4 text-brand-700" /> National ID verified
              </li>
            )}
            {agent.tradeLicenceNo && (
              <li className="flex items-center gap-2">
                <BadgeCheck className="h-4 w-4 text-brand-700" /> Trade licence <span className="num">{agent.tradeLicenceNo}</span>
              </li>
            )}
          </ul>
          <p className="mt-3 text-[13px] text-ink-500">Works in {agent.areaNames.join(", ") || "no area at present"}</p>
          <p className="num mt-1 text-[13px] text-ink-500">
            {agent.liveListings} live {agent.liveListings === 1 ? "listing" : "listings"} · {agent.lettings} {agent.lettings === 1 ? "home" : "homes"} let on ToLet
          </p>
          {linked && (
            <Link href={`/agents/${agent.id}`} className="link mt-2 inline-block text-[13px]">
              View agent
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}
