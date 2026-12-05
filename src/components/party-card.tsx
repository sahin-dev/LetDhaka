import { Check, Minus, Clock } from "lucide-react";
import type { PartyProfile } from "@/lib/people";
import type { TrustView } from "@/lib/trust";
import { formatMonth } from "@/lib/format";
import { TrustPanel } from "./trust-panel";
import { Avatar, cn } from "./ui";

/** The checks we have done on a person, as a short list. */
export function VerificationList({ p, className }: { p: PartyProfile; className?: string }) {
  const rows: { ok: boolean | "pending"; label: string }[] = [
    { ok: p.phoneVerified, label: p.phoneVerified ? "Phone number verified" : "Phone not verified" },
    {
      ok: p.identity === "verified" ? true : p.identity === "pending" ? "pending" : false,
      label: p.identity === "verified" ? "National ID verified" : p.identity === "pending" ? "National ID under review" : "National ID not verified",
    },
  ];
  return (
    <ul className={cn("space-y-1.5 text-[13px]", className)}>
      {rows.map((r) => (
        <li key={r.label} className="flex items-center gap-2">
          <span
            className={cn(
              "flex h-4 w-4 shrink-0 items-center justify-center rounded-full",
              r.ok === true ? "bg-brand-700 text-white" : r.ok === "pending" ? "bg-amber-100 text-amber-700" : "bg-ink-200 text-ink-500",
            )}
          >
            {r.ok === true ? <Check className="h-2.5 w-2.5" strokeWidth={3} /> : r.ok === "pending" ? <Clock className="h-2.5 w-2.5" strokeWidth={3} /> : <Minus className="h-2.5 w-2.5" strokeWidth={3} />}
          </span>
          <span className={r.ok === true ? "text-ink-800" : "text-ink-500"}>{r.label}</span>
        </li>
      ))}
    </ul>
  );
}

/** Small inline badges, for lists. */
export function VerificationBadges({ p }: { p: PartyProfile }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
      <span className={cn("inline-flex items-center gap-1", p.phoneVerified ? "text-brand-800" : "text-ink-500")}>
        {p.phoneVerified ? <Check className="h-3 w-3" strokeWidth={3} /> : <Minus className="h-3 w-3" />} Phone
      </span>
      <span className={cn("inline-flex items-center gap-1", p.identity === "verified" ? "text-brand-800" : p.identity === "pending" ? "text-amber-700" : "text-ink-500")}>
        {p.identity === "verified" ? <Check className="h-3 w-3" strokeWidth={3} /> : p.identity === "pending" ? <Clock className="h-3 w-3" /> : <Minus className="h-3 w-3" />} National ID
      </span>
    </span>
  );
}

/**
 * Everything one party can see about the other: identity checks, history on the platform
 * and, with ToLet Plus, private reviews from earlier tenancies.
 */
export function PartyCard({
  profile,
  role,
  trust,
  extra,
  className,
}: {
  profile: PartyProfile;
  role: "tenant" | "landlord";
  trust?: TrustView | null;
  extra?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("rounded-xl border border-ink-200 bg-white", className)}>
      <div className="flex items-start gap-3 p-4">
        <Avatar name={profile.name} className="h-10 w-10" />
        <div className="min-w-0 flex-1">
          <div className="truncate font-semibold text-ink-900">{profile.name}</div>
          <div className="text-[13px] text-ink-500">
            {role === "tenant" ? "Tenant" : "Owner"} · on ToLet since {formatMonth(profile.memberSince)}
            {profile.tenancies > 0 && ` · ${profile.tenancies} signed ${profile.tenancies === 1 ? "tenancy" : "tenancies"}`}
          </div>
          <VerificationList p={profile} className="mt-3" />
          {extra}
        </div>
      </div>
      {trust && trust.state !== "none" && (
        <div className="border-t border-ink-100 p-4">
          <TrustPanel view={trust} subject={role} name={profile.name} bare />
        </div>
      )}
    </div>
  );
}
