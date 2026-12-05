import Link from "next/link";

export function Logo({ className = "" }: { className?: string }) {
  return (
    <Link href="/" className={`group inline-flex items-center gap-2 ${className}`} aria-label="ToLet Dhaka home">
      <svg viewBox="0 0 28 28" className="h-7 w-7 text-ink-900" aria-hidden>
        <rect x="0.75" y="0.75" width="26.5" height="26.5" rx="6.5" fill="currentColor" />
        <path d="M7.5 13.2 14 8l6.5 5.2V20.5h-13z" fill="none" stroke="#f8f7f4" strokeWidth="1.8" strokeLinejoin="round" />
        <path d="M12.2 20.5v-4.1h3.6v4.1" fill="none" stroke="#f8f7f4" strokeWidth="1.8" strokeLinejoin="round" />
        <circle cx="21.5" cy="6.5" r="2" fill="#5a9e7a" />
      </svg>
      <span className="text-[16px] font-semibold tracking-[-0.02em] text-ink-900">
        ToLet <span className="font-normal text-ink-500">Dhaka</span>
      </span>
    </Link>
  );
}
