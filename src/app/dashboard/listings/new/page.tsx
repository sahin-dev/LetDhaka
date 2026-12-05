import type { Metadata } from "next";
import { requireMode } from "@/lib/auth";
import { ListingWizard } from "../listing-wizard";

export const metadata: Metadata = { title: "Post a To-Let" };

export default async function NewListingPage() {
  await requireMode("landlord", "/dashboard/listings/new");
  return (
    <div className="container-page py-10">
      <h1 className="text-[28px] font-semibold tracking-[-0.02em] sm:text-[32px]">Post a To-Let</h1>
      <p className="mt-1.5 text-[15px] text-ink-500">Free. Takes about 5 minutes. Clean listings go live straight away.</p>
      <div className="mt-8">
        <ListingWizard mode="create" />
      </div>
    </div>
  );
}
