import type { Metadata } from "next";
import { Check } from "lucide-react";
import { Badge, PageHeader } from "@/components/ui";
import { redirect } from "next/navigation";
import { MODE_HOME, modeOf } from "@/lib/account-mode";
import { getCurrentUser } from "@/lib/auth";
import { PLANS, type PlanKey } from "@/lib/constants";
import { formatDate } from "@/lib/format";
import { paymentMode } from "@/lib/payments";
import { activePlans } from "@/lib/trust";
import { BuyButton } from "./buy-button";

export const metadata: Metadata = { title: "ToLet Plus" };

export default async function PlansPage() {
  const user = await getCurrentUser();
  const account = modeOf(user);
  // ToLet Plus is for tenants and owners.
  if (account === "admin" || account === "agent") redirect(MODE_HOME[account]);
  const active = user ? await activePlans(user._id) : {};
  const mode = paymentMode();
  // Guests compare both plans; a signed-in account sees the one plan it can buy.
  const keys = (Object.keys(PLANS) as PlanKey[]).filter((k) => !account || PLANS[k].audience === account);

  return (
    <div className="container-page py-10">
      <PageHeader title="ToLet Plus" subtitle="Rent with confidence. See the private track record of the person you are about to rent with." />

      <div className={keys.length > 1 ? "mt-8 grid gap-5 md:grid-cols-2" : "mt-8 max-w-xl"}>
        {keys.map((k) => {
          const plan = PLANS[k];
          const until = active[k];
          return (
            <div key={k} className="card flex flex-col p-6">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="eyebrow">For {plan.audience === "landlord" ? "owners" : "tenants"}</div>
                  <h2 className="mt-1 text-xl font-semibold tracking-[-0.01em] text-ink-900">{plan.name}</h2>
                </div>
                {until && <Badge tone="brand">Active until {formatDate(until)}</Badge>}
              </div>
              <div className="mt-4 flex items-baseline gap-1">
                <span className="num font-serif text-[44px] leading-none text-ink-900">৳{plan.price}</span>
                <span className="text-ink-500">/ {plan.days} days</span>
              </div>
              <ul className="mt-5 flex-1 space-y-2.5 text-[15px] text-ink-700">
                {plan.perks.map((perk) => (
                  <li key={perk} className="flex gap-2.5">
                    <Check className="mt-1 h-4 w-4 shrink-0 text-ink-900" strokeWidth={2.5} /> {perk}
                  </li>
                ))}
              </ul>
              <div className="mt-6">
                <BuyButton plan={k} signedIn={!!user} active={!!until} mode={mode} />
              </div>
            </div>
          );
        })}
      </div>
      {mode === "demo" && (
        <p className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Development mode: checkout activates the plan straight away and no money is taken. Connect a payment gateway (e.g. SSLCommerz or bKash) in <code>lib/payments.ts</code> before launch.
        </p>
      )}

      <section className="mt-14">
        <h2 className="text-xl font-semibold tracking-[-0.01em] text-ink-900">How reviews work</h2>
        <div className="mt-5 grid gap-4 md:grid-cols-3">
          <How n={1} title="Only from real tenancies">
            A review can be written only after both sides sign a rental agreement on ToLet Dhaka and the tenancy starts. No fake reviews from strangers.
          </How>
          <How n={2} title="Hidden from both parties">
            Nobody can see the reviews written about them, or who wrote them. That keeps reviews honest and prevents arguments or retaliation.
          </How>
          <How n={3} title="Shown only when it matters">
            Owners see a tenant’s record only after that tenant contacts them. Tenants see an owner’s record on that owner’s listings.
          </How>
        </div>
      </section>
    </div>
  );
}

function How({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <div className="border-t border-ink-900 pt-4">
      <span className="num font-serif text-2xl text-ink-300">0{n}</span>
      <div className="mt-2 font-medium text-ink-900">{title}</div>
      <p className="mt-1 text-sm leading-relaxed text-ink-600">{children}</p>
    </div>
  );
}
