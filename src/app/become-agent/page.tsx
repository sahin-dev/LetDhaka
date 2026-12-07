import type { Metadata } from "next";
import Link from "next/link";
import { SwitchAccountButton } from "@/components/account-switch";
import { ButtonLink } from "@/components/ui";
import { modeOf } from "@/lib/account-mode";
import { AGENT_RULES } from "@/lib/agent-rules";
import { maxFeePercent } from "@/lib/agents";
import { getCurrentUser } from "@/lib/auth";
import { AGENT_MAX_AREAS } from "@/lib/constants";
import { connectDB } from "@/lib/db";
import { AgentApplication } from "@/lib/models";

export const metadata: Metadata = {
  title: "Become an agent",
  description: "Apply to list and let homes for owners on ToLet Dhaka in the areas you know.",
};

export default async function BecomeAgentPage() {
  await connectDB();
  const user = await getCurrentUser();
  const approved = !!user?.roles.includes("agent");
  const applied = user ? await AgentApplication.exists({ user: user._id }) : null;
  const admin = modeOf(user) === "admin";

  const steps = [
    ["Verify yourself", "Log in with your mobile number and get your National ID verified on your profile."],
    ["Apply", `Choose up to ${AGENT_MAX_AREAS} areas and the charge you propose. Agencies add a trade licence.`],
    ["We review", "Usually within three working days. You may be approved for some of the areas you asked for."],
    ["Work", "List homes for owners, handle enquiries and visits, prepare agreements and track your charges."],
  ];

  return (
    <div className="container-page max-w-3xl py-12">
      <div className="eyebrow">For agents and agencies</div>
      <h1 className="mt-2 font-serif text-[34px] leading-tight tracking-[-0.01em] text-ink-900 sm:text-[44px]">Let homes in the areas you know</h1>
      <p className="mt-3 max-w-prose text-[16px] leading-relaxed text-ink-600">
        Approved agents manage listings for owners and are the tenant’s single point of contact. You set your own charge, up to {maxFeePercent()}% of one month’s
        rent, and tenants see it before they write to you.
      </p>

      <div className="mt-7 flex flex-wrap gap-3">
        {admin ? (
          <p className="text-sm text-ink-600">Admin accounts cannot be agents.</p>
        ) : approved ? (
          <SwitchAccountButton to="agent" label="Open your agent account" size="lg" />
        ) : !user ? (
          <ButtonLink href="/login?next=/become-agent/apply" variant="dark" size="lg">
            Log in to apply
          </ButtonLink>
        ) : (
          <>
            <ButtonLink href={applied ? "/become-agent/status" : "/become-agent/apply"} variant="dark" size="lg">
              {applied ? "See your application" : "Apply now"}
            </ButtonLink>
          </>
        )}
        <ButtonLink href="/agents" variant="secondary" size="lg">
          See approved agents
        </ButtonLink>
      </div>

      <ol className="mt-12 grid gap-4 sm:grid-cols-2">
        {steps.map(([title, body], i) => (
          <li key={title} className="card p-5">
            <div className="num text-[13px] font-semibold text-brand-700">Step {i + 1}</div>
            <div className="mt-1 font-semibold text-ink-900">{title}</div>
            <p className="mt-1 text-sm leading-relaxed text-ink-600">{body}</p>
          </li>
        ))}
      </ol>

      <h2 className="mt-12 text-[19px] font-semibold text-ink-900">Agent rules</h2>
      <ul className="mt-3 list-disc space-y-2 pl-5 text-[15px] leading-relaxed text-ink-700">
        {AGENT_RULES.map((r) => (
          <li key={r}>{r}</li>
        ))}
      </ul>
      <p className="mt-4 text-[13px] text-ink-500">
        Breaking them can end your approval. See also the <Link href="/terms" className="link">terms of use</Link>.
      </p>
    </div>
  );
}
