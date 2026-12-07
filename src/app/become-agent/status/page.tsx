import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { SwitchAccountButton } from "@/components/account-switch";
import { ActionButton } from "@/components/action-button";
import { ButtonLink, Notice, PageHeader } from "@/components/ui";
import { applyBlocker } from "@/lib/agent-application";
import { getArea } from "@/lib/areas";
import { requireMember } from "@/lib/auth";
import { AGENT_APPLICATION_STATUS, AGENT_TYPES, type AgentApplicationStatus, type AgentType } from "@/lib/constants";
import { feeRate, payerText, plainFee } from "@/lib/fees";
import { formatDate } from "@/lib/format";
import { AgentApplication, AgentProfile } from "@/lib/models";

export const metadata: Metadata = { title: "Your agent application" };

export default async function ApplicationStatusPage() {
  const { user, mode } = await requireMember("/become-agent/status");
  const [app, profile] = await Promise.all([
    AgentApplication.findOne({ user: user._id }).sort({ createdAt: -1 }).lean(),
    AgentProfile.findOne({ user: user._id }).lean(),
  ]);
  if (!app && !profile) redirect("/become-agent");
  const status = (app?.status ?? "approved") as AgentApplicationStatus;
  const blocker = !app?.open && profile?.status !== "active" ? await applyBlocker(user) : null;
  const fee = plainFee(app?.proposedFee);

  return (
    <div className="container-page max-w-2xl py-10">
      <PageHeader title="Your agent application" subtitle={app ? `Sent ${formatDate(app.submittedAt)}` : undefined} />

      {profile?.status === "active" ? (
        <Notice tone="brand" className="mt-6" title="You are an approved agent">
          You can list in {(profile.areas as string[]).map((a) => getArea(a)?.name ?? a).join(", ")}.
          <span className="mt-3 block">
            {mode === "agent" ? (
              <ButtonLink href="/agent" variant="dark" size="sm">
                Open the agent dashboard
              </ButtonLink>
            ) : (
              <SwitchAccountButton to="agent" size="sm" />
            )}
          </span>
        </Notice>
      ) : profile ? (
        <Notice tone="red" className="mt-6" title={profile.status === "suspended" ? "Your agent account is suspended" : "Your agent approval was withdrawn"}>
          {profile.statusReason || "Contact support for details."}
          {!blocker && profile.status === "revoked" && !app?.open && (
            <span className="mt-3 block">
              <ButtonLink href="/become-agent/apply" variant="dark" size="sm">
                Apply again
              </ButtonLink>
            </span>
          )}
        </Notice>
      ) : null}

      {app && (profile?.status !== "active" || app.open) && (
        <div className="card mt-6 divide-y divide-ink-100">
          <div className="p-5">
            <div className="text-[13px] text-ink-500">Status</div>
            <div className="mt-0.5 text-lg font-semibold text-ink-900">{AGENT_APPLICATION_STATUS[status]}</div>
            {status === "pending" && <p className="mt-1 text-sm text-ink-600">We usually answer within three working days and will notify you here.</p>}
            {app.note && <p className="mt-2 text-sm leading-relaxed text-ink-700">{app.note}</p>}
          </div>
          <dl className="px-5 py-2">
            <div className="kv">
              <dt>Applying as</dt>
              <dd>
                {app.displayName} · {AGENT_TYPES[app.type as AgentType]}
              </dd>
            </div>
            <div className="kv">
              <dt>Areas asked for</dt>
              <dd>{(app.areas as string[]).map((a) => getArea(a)?.name ?? a).join(", ")}</dd>
            </div>
            {fee && (
              <div className="kv">
                <dt>Proposed charge</dt>
                <dd>
                  {feeRate(fee)}, {payerText(fee)}
                </dd>
              </div>
            )}
          </dl>
          {app.open && (
            <div className="flex flex-wrap gap-2 p-5">
              <ButtonLink href="/become-agent/apply" variant={status === "info_requested" ? "dark" : "secondary"} size="sm">
                {status === "info_requested" ? "Add what we asked for" : "View"}
              </ButtonLink>
              <ActionButton url={`/api/agent-applications/${app._id}`} method="DELETE" done="Application withdrawn" variant="ghost" confirm={{ title: "Withdraw your application?", text: "You can apply again later.", action: "Withdraw" }}>
                Withdraw
              </ActionButton>
            </div>
          )}
          {!app.open && !profile && (
            <div className="p-5">
              {blocker ? (
                <p className="text-sm text-ink-600">{blocker}</p>
              ) : (
                <ButtonLink href="/become-agent/apply" variant="secondary" size="sm">
                  Apply again
                </ButtonLink>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
