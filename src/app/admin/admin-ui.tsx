import Link from "next/link";
import type { ReactNode } from "react";
import { AlertTriangle, ChevronLeft, ChevronRight, Clock, Search } from "lucide-react";
import { buttonClass, cn } from "@/components/ui";
import { PAGE_SIZE } from "@/lib/admin";

/** Page heading inside the console. */
export function AdminHeader({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="flex flex-col gap-3 border-b border-ink-200 pb-5 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        <h1 className="text-2xl font-semibold tracking-[-0.02em] text-ink-900">{title}</h1>
        {subtitle && <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-ink-500">{subtitle}</p>}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

const hoursSince = (d: Date | string) => (Date.now() - new Date(d).getTime()) / 3_600_000;

/** How long an item has waited, against the queue's response target. */
export function Age({ since, slaHours }: { since: Date | string | null | undefined; slaHours: number }) {
  if (!since) return null;
  const hours = hoursSince(since);
  const late = hours >= slaHours;
  const soon = !late && hours >= slaHours * 0.75;
  const text = hours < 1 ? `${Math.max(1, Math.round(hours * 60))} min` : hours < 48 ? `${Math.floor(hours)} h` : `${Math.floor(hours / 24)} days`;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-medium leading-5",
        late ? "bg-red-50 text-red-700" : soon ? "bg-amber-50 text-amber-800" : "bg-ink-100 text-ink-600",
      )}
      title={`Target: ${slaHours} hours`}
    >
      {late ? <AlertTriangle className="h-3 w-3" /> : <Clock className="h-3 w-3" />}
      Waiting {text}
      {late && " · past target"}
    </span>
  );
}

/** "Showing 21–40 of 132" with previous and next links that keep the current filters. */
export function Pager({ page, total, basePath, params }: { page: number; total: number; basePath: string; params: Record<string, string> }) {
  if (total === 0) return null;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const href = (p: number) => {
    const q = new URLSearchParams(Object.entries(params).filter(([, v]) => v));
    if (p > 1) q.set("page", String(p));
    const s = q.toString();
    return s ? `${basePath}?${s}` : basePath;
  };
  const from = (page - 1) * PAGE_SIZE + 1;
  const to = Math.min(total, page * PAGE_SIZE);
  return (
    <nav className="mt-4 flex items-center justify-between gap-4 text-sm text-ink-500" aria-label="Pages">
      <span className="num">
        {from > total ? "No more results" : `Showing ${from.toLocaleString("en-IN")}–${to.toLocaleString("en-IN")} of ${total.toLocaleString("en-IN")}`}
      </span>
      {pages > 1 && (
        <span className="flex items-center gap-2">
          {page > 1 ? (
            <Link href={href(page - 1)} className={buttonClass({ variant: "secondary", size: "sm" })}>
              <ChevronLeft className="h-4 w-4" /> Previous
            </Link>
          ) : null}
          <span className="num px-1">
            Page {page} of {pages}
          </span>
          {page < pages ? (
            <Link href={href(page + 1)} className={buttonClass({ variant: "secondary", size: "sm" })}>
              Next <ChevronRight className="h-4 w-4" />
            </Link>
          ) : null}
        </span>
      )}
    </nav>
  );
}

type Option = { value: string; label: string };

/** A GET form: works without JavaScript and keeps filters in the URL, so a view can be shared with another admin. */
export function FilterBar({
  action,
  q,
  placeholder,
  selects = [],
}: {
  action: string;
  q?: string;
  placeholder?: string;
  selects?: { name: string; value: string; label: string; options: Option[] }[];
}) {
  return (
    <form action={action} method="get" className="mt-5 flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center" role="search">
      {placeholder !== undefined && (
        <label className="relative min-w-0 flex-1 sm:min-w-64">
          <span className="sr-only">Search</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
          <input name="q" defaultValue={q} placeholder={placeholder} className="input h-10 pl-9 text-sm" />
        </label>
      )}
      {selects.map((s) => (
        <label key={s.name} className="sm:w-44">
          <span className="sr-only">{s.label}</span>
          <select name={s.name} defaultValue={s.value} className="input h-10 text-sm" aria-label={s.label}>
            {s.options.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
      ))}
      <div className="flex gap-2">
        <button type="submit" className={buttonClass({ variant: "dark", size: "md" }, "h-10")}>
          Apply
        </button>
        <Link href={action} className={buttonClass({ variant: "ghost", size: "md" }, "h-10")}>
          Clear
        </Link>
      </div>
    </form>
  );
}

/** Table shell with a horizontal scroll on small screens. */
export function DataTable({ head, children, empty }: { head: ReactNode; children: ReactNode; empty?: ReactNode }) {
  return (
    <div className="mt-4 overflow-x-auto rounded-xl border border-ink-200 bg-white">
      <table className="w-full min-w-[720px] text-left text-sm">
        <thead className="border-b border-ink-200 bg-ink-50/70 text-xs font-medium text-ink-500">{head}</thead>
        <tbody className="divide-y divide-ink-100">{children}</tbody>
      </table>
      {empty}
    </div>
  );
}

export const th = "px-4 py-2.5 font-medium";
export const td = "px-4 py-3 align-top";

/** Stat tile: label, value, and an optional comparison line. */
export function StatTile({ label, value, detail, href }: { label: string; value: string | number; detail?: ReactNode; href?: string }) {
  const body = (
    <>
      <div className="text-[13px] text-ink-500">{label}</div>
      <div className="num mt-1.5 text-2xl font-semibold tracking-[-0.01em] text-ink-900">{typeof value === "number" ? value.toLocaleString("en-IN") : value}</div>
      {detail && <div className="mt-1 text-xs text-ink-500">{detail}</div>}
    </>
  );
  return href ? (
    <Link href={href} className="block bg-white p-4 transition-colors hover:bg-ink-50">
      {body}
    </Link>
  ) : (
    <div className="bg-white p-4">{body}</div>
  );
}

/**
 * Daily counts for the last N days as thin columns from one baseline. One series, so no legend:
 * the title names it. Each column has a hover/focus tooltip, and the numbers are also in a table.
 */
export function DailyColumns({ title, data, unit }: { title: string; data: { day: string; n: number }[]; unit: string }) {
  const total = data.reduce((s, d) => s + d.n, 0);
  const top = niceCeil(Math.max(...data.map((d) => d.n), 1));
  const label = (day: string) => new Date(`${day}T06:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
  return (
    <figure className="rounded-xl border border-ink-200 bg-white p-5">
      <figcaption className="flex items-baseline justify-between gap-3">
        <span className="text-sm font-semibold text-ink-900">{title}</span>
        <span className="num text-xs text-ink-500">
          {total.toLocaleString("en-IN")} in {data.length} days
        </span>
      </figcaption>
      <div className="mt-4 flex gap-2">
        <div className="num flex h-32 flex-col justify-between text-right text-[11px] leading-none text-ink-400" aria-hidden>
          <span>{top.toLocaleString("en-IN")}</span>
          <span>{(top / 2).toLocaleString("en-IN")}</span>
          <span>0</span>
        </div>
        <div className="relative h-32 flex-1">
          <div className="absolute inset-x-0 top-0 border-t border-ink-100" aria-hidden />
          <div className="absolute inset-x-0 top-1/2 border-t border-ink-100" aria-hidden />
          <div className="absolute inset-x-0 bottom-0 border-t border-ink-200" aria-hidden />
          <div className="absolute inset-0 flex items-end gap-[2px]">
            {data.map((d) => (
              <div
                key={d.day}
                tabIndex={0}
                aria-label={`${label(d.day)}: ${d.n} ${unit}`}
                className="group relative flex h-full flex-1 items-end justify-center outline-none"
              >
                <div
                  className="w-full max-w-[24px] rounded-t-[4px] bg-brand-600 transition-colors group-hover:bg-brand-800 group-focus-visible:bg-brand-800"
                  style={{ height: d.n ? `${Math.max(2, (d.n / top) * 100)}%` : 0 }}
                />
                <div className="pointer-events-none absolute bottom-full z-10 mb-1 hidden whitespace-nowrap rounded-md bg-ink-900 px-2 py-1 text-xs text-white shadow-lift group-hover:block group-focus-visible:block">
                  <span className="num font-semibold">{d.n}</span> {unit} · {label(d.day)}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
      <div className="mt-1.5 flex justify-between pl-8 text-[11px] text-ink-400" aria-hidden>
        <span>{label(data[0].day)}</span>
        <span>{label(data[Math.floor(data.length / 2)].day)}</span>
        <span>{label(data[data.length - 1].day)}</span>
      </div>
      <details className="mt-3 text-xs text-ink-500">
        <summary className="cursor-pointer select-none hover:text-ink-800">Show as table</summary>
        <table className="mt-2 w-full">
          <tbody>
            {data
              .slice()
              .reverse()
              .map((d) => (
                <tr key={d.day} className="border-b border-ink-100 last:border-0">
                  <td className="py-1">{label(d.day)}</td>
                  <td className="num py-1 text-right font-medium text-ink-800">{d.n}</td>
                </tr>
              ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}

function niceCeil(n: number) {
  if (n <= 4) return 4;
  const pow = 10 ** Math.floor(Math.log10(n));
  // Even multiples, so the half-way tick is a whole number.
  for (const m of [1, 2, 4, 6, 8, 10]) if (m * pow >= n) return m * pow;
  return 10 * pow;
}
