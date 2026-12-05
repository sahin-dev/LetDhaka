import type { Metadata } from "next";
import { Check, Clock } from "lucide-react";
import { SwitchAccountButton } from "@/components/account-switch";
import { Badge, PageHeader } from "@/components/ui";
import { MODE_LABEL, MODE_SUMMARY } from "@/lib/account-mode";
import { requireMember } from "@/lib/auth";
import { formatDate, formatMonth, formatPhone } from "@/lib/format";
import { Tenancy } from "@/lib/models";
import { activePlans } from "@/lib/trust";
import { PLANS, type PlanKey } from "@/lib/constants";
import { IdentityForm, NameForm } from "./account-client";

export const metadata: Metadata = { title: "Profile and verification" };

export default async function AccountPage() {
  const { user, mode } = await requireMember("/account");
  const [plans, asTenant, asLandlord] = await Promise.all([
    activePlans(user._id),
    Tenancy.countDocuments({ tenant: user._id }),
    Tenancy.countDocuments({ landlord: user._id }),
  ]);
  const id = user.identity;
  const status = id?.status ?? "none";

  return (
    <div className="container-page max-w-4xl py-10">
      <PageHeader title="Profile and verification" subtitle="What owners and tenants see about you before they rent with you." />

      <div className="mt-8 grid gap-10 md:grid-cols-[220px_minmax(0,1fr)]">
        <div className="text-sm text-ink-500">
          <div className="eyebrow">Profile</div>
          <p className="mt-2 leading-relaxed">Your name appears on messages, viewings and agreements.</p>
        </div>
        <div className="card divide-y divide-ink-100">
          <div className="p-5">
            <NameForm initial={user.name} />
          </div>
          <dl className="px-5 py-2">
            <div className="kv">
              <dt>Mobile number</dt>
              <dd className="num">{formatPhone(user.phone)}</dd>
            </div>
            <div className="kv">
              <dt>Member since</dt>
              <dd>{formatMonth(user.createdAt as unknown as Date)}</dd>
            </div>
            <div className="kv">
              <dt>Tenancies on ToLet</dt>
              <dd className="num">
                {asTenant} as tenant · {asLandlord} as owner
              </dd>
            </div>
          </dl>
        </div>

        <div className="text-sm text-ink-500">
          <div className="eyebrow">Verification</div>
          <p className="mt-2 leading-relaxed">Owners are more likely to accept a tenant whose ID is verified. The same goes for tenants choosing an owner.</p>
        </div>
        <div className="card divide-y divide-ink-100">
          <Row
            done={!!user.phoneVerifiedAt}
            title="Mobile number"
            body={user.phoneVerifiedAt ? `Verified by one-time code on ${formatDate(user.phoneVerifiedAt)}.` : "Verified automatically the next time you log in with a code."}
          />
          <div className="p-5">
            <div className="flex items-start gap-3">
              <Mark state={status === "verified" ? "done" : status === "pending" ? "pending" : "todo"} />
              <div className="min-w-0 flex-1">
                <div className="font-medium text-ink-900">National ID</div>
                {status === "verified" && (
                  <p className="mt-0.5 text-sm text-ink-500">
                    Verified{id?.reviewedAt ? ` on ${formatDate(id.reviewedAt)}` : ""} · {id?.fullName} · NID ending {id?.nidLast4}
                  </p>
                )}
                {status === "pending" && (
                  <p className="mt-0.5 text-sm text-ink-500">
                    Submitted {id?.submittedAt ? formatDate(id.submittedAt) : ""}. We usually review within one working day and will notify you.
                  </p>
                )}
                {status === "rejected" && (
                  <p className="mt-0.5 text-sm text-red-700">We could not verify the last submission: {id?.note || "the details did not match the photos"}. Please try again.</p>
                )}
                {status === "none" && <p className="mt-0.5 text-sm text-ink-500">Add your NID details and photos of both sides of the card.</p>}
                {(status === "none" || status === "rejected") && (
                  <div className="mt-5">
                    <IdentityForm defaultName={user.name} />
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        <div className="text-sm text-ink-500">
          <div className="eyebrow">Accounts</div>
          <p className="mt-2 leading-relaxed">One login, two accounts. Each shows only its own messages, viewings and notifications.</p>
        </div>
        <div className="card divide-y divide-ink-100">
          {(["tenant", "landlord"] as const).map((m) => (
            <div key={m} className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <div className="flex items-center gap-2 font-medium text-ink-900">
                  {MODE_LABEL[m]} account
                  {m === mode && <Badge tone="brand">Using now</Badge>}
                  {m === "landlord" && !user.roles.includes("landlord") && <Badge>Not opened yet</Badge>}
                </div>
                <p className="mt-0.5 text-sm text-ink-500">{MODE_SUMMARY[m]}</p>
              </div>
              {m !== mode && (
                <SwitchAccountButton
                  to={m}
                  variant="secondary"
                  size="sm"
                  className="shrink-0"
                  label={m === "landlord" && !user.roles.includes("landlord") ? "Open owner account" : `Switch to ${MODE_LABEL[m].toLowerCase()}`}
                />
              )}
            </div>
          ))}
        </div>

        <div className="text-sm text-ink-500">
          <div className="eyebrow">Plans</div>
        </div>
        <div className="card divide-y divide-ink-100">
          {(Object.keys(PLANS) as PlanKey[]).filter((k) => PLANS[k].audience === mode).map((k) => (
            <div key={k} className="flex items-center justify-between gap-4 p-5 text-sm">
              <div>
                <div className="font-medium text-ink-900">{PLANS[k].name}</div>
                <div className="text-ink-500">{plans[k] ? `Active until ${formatDate(plans[k]!)}` : `৳${PLANS[k].price} for ${PLANS[k].days} days`}</div>
              </div>
              <a href="/plans" className="link text-[13px]">
                {plans[k] ? "Extend" : "View"}
              </a>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function Mark({ state }: { state: "done" | "pending" | "todo" }) {
  return (
    <span
      className={
        state === "done"
          ? "mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand-700 text-white"
          : state === "pending"
            ? "mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-amber-100 text-amber-700"
            : "mt-0.5 h-5 w-5 shrink-0 rounded-full border-2 border-dashed border-ink-300"
      }
    >
      {state === "done" && <Check className="h-3 w-3" strokeWidth={3} />}
      {state === "pending" && <Clock className="h-3 w-3" strokeWidth={2.5} />}
    </span>
  );
}

function Row({ done, title, body }: { done: boolean; title: string; body: string }) {
  return (
    <div className="flex items-start gap-3 p-5">
      <Mark state={done ? "done" : "todo"} />
      <div>
        <div className="font-medium text-ink-900">{title}</div>
        <p className="mt-0.5 text-sm text-ink-500">{body}</p>
      </div>
    </div>
  );
}
