import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AgentCard } from "@/components/agent-card";
import { ListingCard } from "@/components/listing-card";
import { EmptyState, Notice } from "@/components/ui";
import { modeOf } from "@/lib/account-mode";
import { publicAgent } from "@/lib/agent-public";
import { getCurrentUser } from "@/lib/auth";
import { connectDB } from "@/lib/db";
import { feeRate, payerText } from "@/lib/fees";
import { expireStale, toDTO } from "@/lib/listings";
import { Listing, type ListingDoc } from "@/lib/models";

export async function generateMetadata({ params }: PageProps<"/agents/[id]">): Promise<Metadata> {
  await connectDB();
  const agent = await publicAgent((await params).id);
  return { title: agent ? `${agent.name}, agent` : "Agent not found" };
}

export default async function AgentPublicPage({ params }: PageProps<"/agents/[id]">) {
  await connectDB();
  const agent = await publicAgent((await params).id);
  if (!agent) notFound();
  await expireStale();
  const [user, docs] = await Promise.all([
    getCurrentUser(),
    agent.active ? Listing.find({ agent: agent.id, status: "live" }).sort({ publishedAt: -1 }).limit(60).lean<ListingDoc[]>() : Promise.resolve([] as ListingDoc[]),
  ]);
  const mode = modeOf(user);
  const renter = !mode || mode === "tenant";
  const favs = new Set((user?.favourites ?? []).map(String));

  return (
    <div className="container-page py-10">
      <div className="max-w-2xl">
        <h1 className="sr-only">{agent.name}</h1>
        {!agent.active && (
          <Notice tone="amber" className="mb-4" title="Not taking work at present">
            This agent is not currently approved. Do not send them any money.
          </Notice>
        )}
        <AgentCard agent={agent} linked={false} />
        {agent.about && <p className="mt-4 whitespace-pre-line text-[15px] leading-relaxed text-ink-700">{agent.about}</p>}
        <dl className="mt-4">
          {agent.officeAddress && (
            <div className="kv">
              <dt>Office</dt>
              <dd>{agent.officeAddress}</dd>
            </div>
          )}
          {agent.workingHours && (
            <div className="kv">
              <dt>Working hours</dt>
              <dd>{agent.workingHours}</dd>
            </div>
          )}
          {agent.defaultFee && (
            <div className="kv">
              <dt>Usual charge</dt>
              <dd>
                {feeRate(agent.defaultFee)}, {payerText(agent.defaultFee)}
              </dd>
            </div>
          )}
        </dl>
        <p className="mt-3 text-[13px] text-ink-500">The charge for each home is shown on its listing. Nothing is due before an agreement is signed.</p>
      </div>

      <h2 className="mt-12 font-serif text-[26px] tracking-[-0.01em] text-ink-900">Homes they are letting</h2>
      {docs.length === 0 ? (
        <EmptyState className="mt-4" title="No live listings" />
      ) : (
        <div className="mt-6 grid gap-x-5 gap-y-9 sm:grid-cols-2 lg:grid-cols-4">
          {docs.map((d) => {
            const l = toDTO(d);
            return <ListingCard key={l.id} l={l} saved={favs.has(l.id)} canSave={renter} compact />;
          })}
        </div>
      )}
    </div>
  );
}
