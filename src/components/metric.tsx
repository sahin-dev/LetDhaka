import Link from "next/link";
import { cn } from "./ui";

/** A row of key numbers, as on the dashboards. */
export function MetricRow({ items }: { items: { label: string; value: string | number; warn?: boolean; href?: string }[] }) {
  return (
    <div className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-ink-200 bg-ink-100 sm:grid-cols-4">
      {items.map((m) => {
        const inner = (
          <>
            <div className="text-[13px] text-ink-500">{m.label}</div>
            <div className={cn("num mt-1 text-[26px] font-semibold tracking-[-0.02em]", m.warn ? "text-amber-700" : "text-ink-900")}>
              {typeof m.value === "number" ? m.value.toLocaleString("en-IN") : m.value}
            </div>
          </>
        );
        return m.href ? (
          <Link key={m.label} href={m.href} className="bg-white px-5 py-4 transition-colors hover:bg-ink-50">
            {inner}
          </Link>
        ) : (
          <div key={m.label} className="bg-white px-5 py-4">
            {inner}
          </div>
        );
      })}
    </div>
  );
}
