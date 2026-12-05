import clsx, { type ClassValue } from "clsx";
import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";

export const cn = (...c: ClassValue[]) => clsx(c);

const base =
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg font-medium transition-colors disabled:pointer-events-none disabled:opacity-45 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600";
const variants = {
  primary: "bg-brand-700 text-white hover:bg-brand-800",
  dark: "bg-ink-900 text-white hover:bg-ink-800",
  secondary: "bg-white text-ink-900 border border-ink-300/80 hover:border-ink-400 hover:bg-ink-50",
  ghost: "text-ink-700 hover:bg-ink-100 hover:text-ink-900",
  soft: "bg-brand-50 text-brand-800 hover:bg-brand-100",
  danger: "bg-white text-red-700 border border-red-200 hover:bg-red-50",
};
const sizes = {
  sm: "h-8 px-3 text-[13px]",
  md: "h-10 px-4 text-sm",
  lg: "h-12 px-5 text-[15px]",
  icon: "h-10 w-10",
};
type BtnStyle = { variant?: keyof typeof variants; size?: keyof typeof sizes };
export const buttonClass = ({ variant = "primary", size = "md" }: BtnStyle = {}, extra?: string) =>
  cn(base, variants[variant], sizes[size], extra);

export function Button({ variant, size, className, ...props }: ComponentProps<"button"> & BtnStyle) {
  return <button className={buttonClass({ variant, size }, className)} {...props} />;
}

export function ButtonLink({ variant, size, className, ...props }: ComponentProps<typeof Link> & BtnStyle) {
  return <Link className={buttonClass({ variant, size }, className)} {...props} />;
}

const badgeTones = {
  neutral: "bg-ink-100 text-ink-700",
  brand: "bg-brand-50 text-brand-800",
  amber: "bg-amber-50 text-amber-800",
  red: "bg-red-50 text-red-700",
  blue: "bg-sky-50 text-sky-800",
  dark: "bg-ink-900/85 text-white backdrop-blur",
  white: "bg-white/95 text-ink-900 shadow-xs backdrop-blur",
  outline: "border border-ink-200 bg-white text-ink-700",
};
export type BadgeTone = keyof typeof badgeTones;
export function Badge({ tone = "neutral", className, children }: { tone?: BadgeTone; className?: string; children: ReactNode }) {
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-medium leading-5", badgeTones[tone], className)}>
      {children}
    </span>
  );
}

/** A small coloured dot + label, for statuses inside lists. */
export function StatusDot({ tone = "neutral", children }: { tone?: "brand" | "amber" | "red" | "neutral" | "blue"; children: ReactNode }) {
  const dot = { brand: "bg-brand-500", amber: "bg-amber-500", red: "bg-red-500", neutral: "bg-ink-400", blue: "bg-sky-500" }[tone];
  return (
    <span className="inline-flex items-center gap-1.5 text-[13px] font-medium text-ink-700">
      <span className={cn("h-1.5 w-1.5 rounded-full", dot)} />
      {children}
    </span>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded-lg bg-ink-200/60", className)} />;
}

export function EmptyState({ icon, title, body, action, className }: { icon?: ReactNode; title: string; body?: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={cn("rounded-xl border border-dashed border-ink-300 px-6 py-14 text-center", className)}>
      {icon && <div className="mx-auto mb-3 flex h-10 w-10 items-center justify-center text-ink-500">{icon}</div>}
      <h3 className="text-base font-semibold text-ink-900">{title}</h3>
      {body && <p className="mx-auto mt-1.5 max-w-md text-sm leading-relaxed text-ink-500">{body}</p>}
      {action && <div className="mt-5 flex justify-center">{action}</div>}
    </div>
  );
}

export function Avatar({ name, className }: { name?: string | null; className?: string }) {
  const initials = (name || "?")
    .split(/\s+/)
    .slice(0, 2)
    .map((s) => s[0]?.toUpperCase())
    .join("");
  return (
    <span className={cn("inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-ink-200 text-[13px] font-semibold text-ink-700", className)}>
      {initials || "?"}
    </span>
  );
}

export function PageHeader({ title, subtitle, actions, eyebrow }: { title: string; subtitle?: ReactNode; actions?: ReactNode; eyebrow?: ReactNode }) {
  return (
    <div className="flex flex-col gap-4 border-b border-ink-200 pb-6 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        {eyebrow && <div className="eyebrow mb-2">{eyebrow}</div>}
        <h1 className="text-[28px] font-semibold leading-tight tracking-[-0.02em] text-ink-900 sm:text-[32px]">{title}</h1>
        {subtitle && <p className="mt-2 max-w-2xl text-[15px] leading-relaxed text-ink-500">{subtitle}</p>}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

/** Section heading inside a page. */
export function SectionTitle({ children, aside, className }: { children: ReactNode; aside?: ReactNode; className?: string }) {
  return (
    <div className={cn("mb-3 flex items-baseline justify-between gap-4", className)}>
      <h2 className="text-[15px] font-semibold text-ink-900">{children}</h2>
      {aside && <div className="text-[13px] text-ink-500">{aside}</div>}
    </div>
  );
}

/** Callout used for notices. Not for decoration. */
export function Notice({ tone = "neutral", title, children, icon, className }: { tone?: "neutral" | "amber" | "red" | "brand"; title?: ReactNode; children?: ReactNode; icon?: ReactNode; className?: string }) {
  const tones = {
    neutral: "border-ink-200 bg-white text-ink-700",
    amber: "border-amber-200 bg-amber-50/70 text-amber-950",
    red: "border-red-200 bg-red-50 text-red-900",
    brand: "border-brand-200 bg-brand-50/70 text-brand-950",
  };
  return (
    <div className={cn("flex gap-3 rounded-lg border px-4 py-3 text-sm leading-relaxed", tones[tone], className)}>
      {icon && <span className="mt-0.5 shrink-0 opacity-80">{icon}</span>}
      <div className="min-w-0">
        {title && <div className="font-semibold">{title}</div>}
        {children && <div className={title ? "mt-0.5 opacity-90" : ""}>{children}</div>}
      </div>
    </div>
  );
}
