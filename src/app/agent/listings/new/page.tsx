import type { Metadata } from "next";
import { ListingWizard } from "@/app/dashboard/listings/listing-wizard";
import { requireAgent } from "@/lib/agent-page";
import { maxFeePercent } from "@/lib/agents";
import { plainFee } from "@/lib/fees";

export const metadata: Metadata = { title: "List a home for an owner" };

export default async function AgentNewListingPage() {
  const { profile } = await requireAgent("/agent/listings/new");
  return (
    <div className="container-page py-10">
      <h1 className="text-[28px] font-semibold tracking-[-0.02em] sm:text-[32px]">List a home for an owner</h1>
      <p className="mt-1.5 text-[15px] text-ink-500">The owner confirms by text message and login. Nothing goes live before that.</p>
      <div className="mt-8">
        <ListingWizard mode="create" agent={{ areas: [...(profile.areas as string[])], maxPercent: maxFeePercent(), defaultFee: plainFee(profile.defaultFee) }} />
      </div>
    </div>
  );
}
