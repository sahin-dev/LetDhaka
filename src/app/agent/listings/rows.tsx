import { ListingRow, type RowMandate } from "@/app/dashboard/listing-row";
import { FLAG_LABELS, toDTO } from "@/lib/listings";
import { Mandate, type ListingDoc } from "@/lib/models";
import { viewingQueues } from "@/lib/tenancy";

/** An agent's listings with the owner permission behind each. */
export async function AgentListingRows({ agentId, docs }: { agentId: unknown; docs: ListingDoc[] }) {
  const [mandates, queues] = await Promise.all([
    Mandate.find({ agent: agentId, listing: { $in: docs.map((d) => d._id) } }).sort({ createdAt: 1 }).lean(),
    viewingQueues(docs.map((d) => d._id)),
  ]);
  const byListing = new Map<string, RowMandate | null>();
  for (const m of mandates) {
    byListing.set(String(m.listing), m.open ? { id: String(m._id), status: m.status, confirmed: !!m.confirmedAt, ownerName: m.ownerName } : null);
  }
  return (
    <div className="divide-y divide-ink-100 rounded-xl border border-ink-200 bg-white">
      {docs.map((d) => {
        const l = toDTO(d, { privileged: true });
        return (
          <ListingRow
            key={l.id}
            l={l}
            flagLabels={(l.flags ?? []).map((f) => FLAG_LABELS[f] ?? f)}
            queue={queues.get(l.id)?.length ?? 0}
            tenancy={null}
            mandate={byListing.get(l.id) ?? null}
          />
        );
      })}
    </div>
  );
}
