import Link from "next/link";
import { Lock, Star } from "lucide-react";
import { PLANS } from "@/lib/constants";
import type { TrustView } from "@/lib/trust";
import { cn } from "./ui";

export function Stars({ value, className, size = "sm" }: { value: number; className?: string; size?: "sm" | "md" }) {
  const s = size === "md" ? "h-4 w-4" : "h-3.5 w-3.5";
  return (
    <span className={cn("inline-flex items-center gap-px", className)} aria-label={`${value} out of 5`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Star key={i} className={cn(s, i <= Math.round(value) ? "fill-ink-900 text-ink-900" : "fill-ink-200 text-ink-200")} strokeWidth={0} />
      ))}
    </span>
  );
}

/**
 * Reviews of a tenant or owner, as the viewer is allowed to see them (see lib/trust.ts).
 * `subject` is whose track record this is. `bare` drops the outer frame when nested in a card.
 */
export function TrustPanel({ view, subject, name, compact, bare }: { view: TrustView; subject: "tenant" | "landlord"; name: string; compact?: boolean; bare?: boolean }) {
  if (view.state === "none") return null;
  const from = subject === "tenant" ? "previous landlords" : "previous tenants";
  const frame = bare ? "" : cn("rounded-xl border border-ink-200 bg-white", compact ? "p-4" : "p-5");

  if (view.state === "locked") {
    return (
      <div className={frame}>
        <div className="flex items-start gap-3">
          <Lock className="mt-0.5 h-4 w-4 shrink-0 text-ink-500" />
          <div className="min-w-0 text-sm">
            <div className="font-medium text-ink-900">
              {view.count > 0 ? `${view.count} private ${view.count === 1 ? "review" : "reviews"} from ${from}` : `No reviews from ${from} yet`}
            </div>
            <p className="mt-0.5 text-[13px] leading-relaxed text-ink-500">
              {view.count > 0
                ? `Ratings and comments are visible with ${PLANS[view.plan].name}.`
                : "Reviews are written after a tenancy signed on ToLet Dhaka."}
            </p>
            {view.count > 0 && (
              <Link href="/plans" className="link mt-2 inline-block text-[13px]">
                Unlock for ৳{PLANS[view.plan].price} a month
              </Link>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className={frame}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <span className="text-sm font-medium text-ink-900">Reviews from {from}</span>
        {view.average !== null ? (
          <span className="num inline-flex items-center gap-2 text-sm text-ink-600">
            <Stars value={view.average} />
            <b className="font-semibold text-ink-900">{view.average.toFixed(1)}</b>
            <span className="text-ink-500">({view.count})</span>
          </span>
        ) : (
          <span className="text-sm text-ink-500">None yet</span>
        )}
      </div>
      {view.criteria.length > 0 && (
        <dl className="mt-3 space-y-1.5">
          {view.criteria.map((c) => (
            <div key={c.key} className="grid grid-cols-[1fr_auto] items-center gap-x-3 text-[13px] sm:grid-cols-[1fr_120px_auto]">
              <dt className="text-ink-600">{c.label}</dt>
              <div className="hidden h-1 overflow-hidden rounded-full bg-ink-100 sm:block" aria-hidden>
                <div className="h-full rounded-full bg-ink-800" style={{ width: `${(c.average / 5) * 100}%` }} />
              </div>
              <dd className="num w-7 text-right font-medium text-ink-900">{c.average.toFixed(1)}</dd>
            </div>
          ))}
        </dl>
      )}
      {view.reviews.length > 0 && (
        <ul className={cn("mt-4 divide-y divide-ink-100 border-t border-ink-100", compact && "max-h-72 overflow-y-auto pr-1")}>
          {view.reviews.map((r) => (
            <li key={r.id} className="py-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Stars value={r.rating} />
                <span className="text-xs text-ink-500">{r.context}</span>
              </div>
              {r.comment && <p className="mt-1.5 text-sm leading-relaxed text-ink-700">{r.comment}</p>}
            </li>
          ))}
        </ul>
      )}
      <p className="mt-2 text-xs text-ink-500">Private. {name} cannot see these reviews or who wrote them.</p>
    </div>
  );
}
