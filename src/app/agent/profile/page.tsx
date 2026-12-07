import type { Metadata } from "next";
import { ActionButton } from "@/components/action-button";
import { AgentCard } from "@/components/agent-card";
import { Notice, PageHeader } from "@/components/ui";
import { requireAgent } from "@/lib/agent-page";
import { publicAgent } from "@/lib/agent-public";
import { maxFeePercent } from "@/lib/agents";
import { getArea } from "@/lib/areas";
import { DEFAULT_FEE, plainFee } from "@/lib/fees";
import { formatDate } from "@/lib/format";
import { AreaRequestForm, ProfileForm } from "./profile-forms";

export const metadata: Metadata = { title: "Agent profile" };

export default async function AgentProfilePage() {
  const { user, profile } = await requireAgent("/agent/profile");
  const card = await publicAgent(user._id);
  const areas = [...(profile.areas as string[])];
  const asked = [...((profile.areaRequest?.areas as string[] | undefined) ?? [])];
  const name = (a: string) => getArea(a)?.name ?? a;

  return (
    <div className="container-page max-w-2xl py-10">
      <PageHeader title="Agent profile" subtitle="Your name, licence and approved areas are checked by ToLet Dhaka. Contact support to change them." />

      <h2 className="mb-3 mt-8 text-[15px] font-semibold text-ink-900">What tenants see</h2>
      {card && <AgentCard agent={card} />}

      <h2 className="mb-3 mt-10 text-[15px] font-semibold text-ink-900">Areas</h2>
      <div className="card space-y-5 p-5 sm:p-6">
        <ul className="divide-y divide-ink-100">
          {areas.map((a) => (
            <li key={a} className="flex items-center justify-between gap-3 py-2.5">
              <span className="text-sm text-ink-900">{name(a)}</span>
              {areas.length > 1 && (
                <ActionButton
                  url="/api/agent/profile"
                  method="PATCH"
                  body={{ removeArea: a }}
                  done={`${name(a)} removed`}
                  variant="ghost"
                  confirm={{ title: `Stop working in ${name(a)}?`, text: "Your listings there are paused and booked visits are cancelled. Adding the area back needs approval.", action: "Remove area" }}
                >
                  Remove
                </ActionButton>
              )}
            </li>
          ))}
        </ul>
        {asked.length > 0 && (
          <Notice tone="amber" title="Waiting for review">
            You asked for {asked.map(name).join(", ")}
            {profile.areaRequest?.at ? ` on ${formatDate(profile.areaRequest.at)}` : ""}.
          </Notice>
        )}
        <AreaRequestForm current={areas} />
      </div>

      <h2 className="mb-3 mt-10 text-[15px] font-semibold text-ink-900">Details and charge</h2>
      <ProfileForm
        maxPercent={maxFeePercent()}
        initial={{
          about: profile.about ?? "",
          officeAddress: profile.officeAddress ?? "",
          workingHours: profile.workingHours ?? "",
          defaultFee: plainFee(profile.defaultFee) ?? DEFAULT_FEE,
        }}
      />
    </div>
  );
}
