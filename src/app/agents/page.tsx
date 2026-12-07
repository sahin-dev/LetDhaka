import type { Metadata } from "next";
import Link from "next/link";
import { AgentCard } from "@/components/agent-card";
import { EmptyState, PageHeader, cn } from "@/components/ui";
import { publicAgents } from "@/lib/agent-public";
import { AREAS, getArea } from "@/lib/areas";
import { connectDB } from "@/lib/db";
import { AgentProfile } from "@/lib/models";

export const metadata: Metadata = { title: "Approved agents in Dhaka", description: "Agents checked by ToLet Dhaka, by area, with their National ID verified." };

export default async function AgentsPage({ searchParams }: PageProps<"/agents">) {
  await connectDB();
  const sp = await searchParams;
  const area = typeof sp.area === "string" ? getArea(sp.area) : undefined;
  const [agents, covered] = await Promise.all([publicAgents(area?.slug), AgentProfile.find({ status: "active" }).distinct("areas")]);
  const chip = (active: boolean) => cn("chip", active && "!border-ink-900 !bg-ink-900 !text-white");

  return (
    <div className="container-page max-w-4xl py-10">
      <PageHeader title={area ? `Agents in ${area.name}` : "Approved agents"} subtitle="Each one applied to ToLet Dhaka, verified their National ID and agreed to the agent rules." />
      <nav className="mt-6 flex flex-wrap gap-2" aria-label="Area">
        <Link href="/agents" className={chip(!area)}>
          All areas
        </Link>
        {AREAS.filter((a) => (covered as string[]).includes(a.slug)).map((a) => (
          <Link key={a.slug} href={`/agents?area=${a.slug}`} className={chip(area?.slug === a.slug)}>
            {a.name}
          </Link>
        ))}
      </nav>
      {agents.length === 0 ? (
        <EmptyState className="mt-8" title="No approved agents here yet" body={<Link href="/become-agent" className="link">Work in this area? Apply to become an agent.</Link>} />
      ) : (
        <div className="mt-8 grid gap-4 md:grid-cols-2">
          {agents.map((a) => (
            <AgentCard key={a.id} agent={a} />
          ))}
        </div>
      )}
    </div>
  );
}
