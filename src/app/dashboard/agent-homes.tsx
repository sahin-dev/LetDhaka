/** The owner's view of homes an agent handles: the arrangement and a progress summary, not the chats. */
import Link from "next/link";
import { ActionButton } from "@/components/action-button";
import { ButtonLink, StatusDot } from "@/components/ui";
import { publicAgent, type PublicAgent } from "@/lib/agent-public";
import { AGREEMENT_STATUS, LISTING_STATUS, type AgreementStatus, type ListingStatus } from "@/lib/constants";
import { feeRate, payerText, plainFee } from "@/lib/fees";
import { Agreement, Conversation, Mandate, Viewing } from "@/lib/models";
import type { ListingDTO } from "@/lib/listings";

export async function AgentHomes({ ownerId, listings }: { ownerId: unknown; listings: Map<string, ListingDTO> }) {
  const mandates = await Mandate.find({ owner: ownerId, open: true }).sort({ createdAt: -1 }).limit(50).lean();
  if (!mandates.length) return null;
  const ids = mandates.map((m) => m.listing);
  const [chats, visits, agreements, agents] = await Promise.all([
    Conversation.find({ listing: { $in: ids }, agent: { $ne: null } }).select("listing agent").lean(),
    Viewing.find({ listing: { $in: ids }, agent: { $ne: null }, status: { $in: ["requested", "confirmed", "completed"] } }).select("listing agent").lean(),
    Agreement.find({ listing: { $in: ids }, agent: { $ne: null }, status: { $nin: ["draft", "cancelled"] } }).sort({ updatedAt: -1 }).select("listing agent number status").lean(),
    Promise.all([...new Set(mandates.map((m) => String(m.agent)))].map(async (id) => [id, await publicAgent(id)] as const)),
  ]);
  const agentBy = new Map<string, PublicAgent | null>(agents);

  return (
    <section id="agents" className="scroll-mt-24">
      <div className="mb-3 flex items-baseline justify-between gap-4">
        <h2 className="text-[15px] font-semibold text-ink-900">Homes with an agent</h2>
        <span className="text-[13px] text-ink-500">The agent answers tenants; you sign the agreement</span>
      </div>
      <ul className="divide-y divide-ink-100 rounded-xl border border-ink-200 bg-white">
        {mandates.map((m) => {
          const l = listings.get(String(m.listing));
          const agent = agentBy.get(String(m.agent));
          const fee = plainFee(m.fee);
          const mine = <T extends { listing: unknown; agent?: unknown }>(rows: T[]) => rows.filter((r) => String(r.listing) === String(m.listing) && String(r.agent) === String(m.agent));
          const agreement = mine(agreements)[0];
          const pending = m.status === "pending";
          return (
            <li key={String(m._id)} className="p-5">
              <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                <div className="min-w-0">
                  <StatusDot tone={pending ? "amber" : "brand"}>{pending ? "Waiting for your answer" : LISTING_STATUS[(l?.status ?? "paused") as ListingStatus]}</StatusDot>
                  <div className="mt-1 truncate font-medium text-ink-900">{l?.title ?? "Listing removed"}</div>
                  <div className="mt-0.5 text-[13px] text-ink-600">
                    Agent:{" "}
                    <Link href={`/agents/${m.agent}`} className="link">
                      {agent?.name ?? "Agent"}
                    </Link>
                    {agent && !agent.active ? " (not active at present)" : ""}
                    {fee ? ` · charge ${feeRate(fee)}, ${payerText(fee)}` : ""}
                  </div>
                  {!pending && (
                    <div className="num mt-1 text-[13px] text-ink-500">
                      {mine(chats).length} {mine(chats).length === 1 ? "enquiry" : "enquiries"} · {mine(visits).length} {mine(visits).length === 1 ? "visit" : "visits"}
                      {agreement ? (
                        <>
                          {" · "}
                          <Link href={`/agreements/${agreement._id}`} className="link">
                            Agreement {agreement.number}: {AGREEMENT_STATUS[agreement.status as AgreementStatus]}
                          </Link>
                        </>
                      ) : null}
                    </div>
                  )}
                </div>
                <div className="flex shrink-0 flex-wrap gap-2">
                  {pending ? (
                    <ButtonLink href={`/mandates/${m._id}`} variant="dark" size="sm">
                      Check and answer
                    </ButtonLink>
                  ) : (
                    <ActionButton
                      url={`/api/mandates/${m._id}`}
                      body={{ action: "end" }}
                      done="The agent no longer manages this home"
                      confirm={{
                        title: "End this agent’s management?",
                        text: "The listing comes back to you and is paused. Booked visits and unsigned drafts made by the agent are cancelled. A charge already earned from a signed agreement stays due.",
                        action: "End management",
                      }}
                      note={{ field: "reason", label: "Reason (optional)" }}
                    >
                      End management
                    </ActionButton>
                  )}
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
