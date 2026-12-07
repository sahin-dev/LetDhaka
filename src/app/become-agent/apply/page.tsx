import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Notice, PageHeader } from "@/components/ui";
import { applyBlocker } from "@/lib/agent-application";
import { maxFeePercent } from "@/lib/agents";
import { requireMember } from "@/lib/auth";
import type { AgentType } from "@/lib/constants";
import { DEFAULT_FEE, plainFee } from "@/lib/fees";
import { AgentApplication } from "@/lib/models";
import { ApplicationForm } from "./application-form";

export const metadata: Metadata = { title: "Agent application" };

export default async function ApplyPage() {
  const { user } = await requireMember("/become-agent/apply");
  const blocker = await applyBlocker(user);
  const open = await AgentApplication.findOne({ user: user._id, open: true }).lean();
  if (open?.status === "pending") redirect("/become-agent/status");
  const needsId = user.identity?.status !== "verified";

  return (
    <div className="container-page max-w-2xl py-10">
      <PageHeader title={open ? "Update your application" : "Agent application"} subtitle="Only our review team sees your documents." />
      {open?.note && (
        <Notice tone="amber" className="mt-6" title="What we need">
          {open.note}
        </Notice>
      )}
      {blocker ? (
        <Notice tone="amber" className="mt-6" title="You cannot apply yet">
          {blocker}{" "}
          {needsId && (
            <Link href="/account" className="link">
              Go to profile and verification
            </Link>
          )}
        </Notice>
      ) : (
        <div className="mt-8">
          <ApplicationForm
            applicationId={open ? String(open._id) : null}
            maxPercent={maxFeePercent()}
            initial={{
              type: (open?.type as AgentType) ?? "individual",
              displayName: open?.displayName ?? user.name ?? "",
              tradeLicenceNo: open?.tradeLicenceNo ?? "",
              documents: [...((open?.documents as string[]) ?? [])],
              officeAddress: open?.officeAddress ?? "",
              areas: [...((open?.areas as string[]) ?? [])],
              experienceYears: String(open?.experienceYears ?? ""),
              about: open?.about ?? "",
              proposedFee: plainFee(open?.proposedFee) ?? DEFAULT_FEE,
            }}
          />
        </div>
      )}
    </div>
  );
}
