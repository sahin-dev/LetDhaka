import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Briefcase, Building2, KeyRound } from "lucide-react";
import { SwitchAccountButton } from "@/components/account-switch";
import { MODE_HOME, MODE_LABEL, MODE_LABEL_BN, MODE_SUMMARY, isMemberMode, modeOf } from "@/lib/account-mode";
import { requireUser } from "@/lib/auth";

export const metadata: Metadata = { title: "Switch account" };

function safeNext(n: string | string[] | undefined) {
  const v = Array.isArray(n) ? n[0] : n;
  return v && v.startsWith("/") && !v.startsWith("//") ? v : null;
}

/** Shown when a page belongs to the person's other account: says so, and switches with one tap. */
export default async function SwitchPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const to = Array.isArray(sp.to) ? sp.to[0] : sp.to;
  const next = safeNext(sp.next);
  const user = await requireUser(`/switch?to=${to ?? ""}&next=${encodeURIComponent(next ?? "")}`);
  const current = modeOf(user)!;
  if (current === "admin") redirect(MODE_HOME.admin);
  const wanted = isMemberMode(to) ? to : current === "tenant" ? "landlord" : "tenant";
  if (wanted === current) redirect(next ?? MODE_HOME[current]);
  // The agent account exists only after approval.
  if (wanted === "agent" && !user.roles.includes("agent")) redirect("/become-agent");

  const firstTime = wanted === "landlord" && !user.roles.includes("landlord");
  const Icon = wanted === "landlord" ? Building2 : wanted === "agent" ? Briefcase : KeyRound;

  return (
    <div className="container-page flex min-h-[calc(100dvh-8rem)] items-center justify-center py-12">
      <div className="card w-full max-w-md p-8">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-50 text-brand-700">
          <Icon className="h-6 w-6" />
        </div>
        <h1 className="mt-6 text-[24px] font-semibold leading-tight tracking-[-0.02em] text-ink-900">
          {firstTime ? "Open your owner account" : `This is in your ${MODE_LABEL[wanted].toLowerCase()} account`}
        </h1>
        <p className="mt-1 font-bangla text-ink-500">{MODE_LABEL_BN[wanted]} অ্যাকাউন্ট</p>
        <p className="mt-4 text-[15px] leading-relaxed text-ink-600">
          You are using your <b className="font-semibold text-ink-900">{MODE_LABEL[current].toLowerCase()} account</b>. Your {MODE_LABEL[wanted].toLowerCase()} account
          is where you {MODE_SUMMARY[wanted].charAt(0).toLowerCase() + MODE_SUMMARY[wanted].slice(1)}
        </p>
        <p className="mt-3 text-sm leading-relaxed text-ink-500">
          {firstTime
            ? "It uses the same mobile number and profile. You can switch back to your tenant account at any time from the account menu."
            : "Your accounts use the same mobile number and profile. Each shows only its own messages, viewings and notifications."}
        </p>
        <div className="mt-7 flex flex-col gap-2">
          <SwitchAccountButton to={wanted} next={next ?? undefined} size="lg" className="w-full" label={firstTime ? "Open owner account" : undefined} />
          <Link href={MODE_HOME[current]} className="flex h-10 items-center justify-center rounded-lg text-sm font-medium text-ink-600 hover:bg-ink-50 hover:text-ink-900">
            Stay in my {MODE_LABEL[current].toLowerCase()} account
          </Link>
        </div>
      </div>
    </div>
  );
}
