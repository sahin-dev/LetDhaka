import type { ReactNode } from "react";
import Link from "next/link";
import { PageHeader } from "./ui";

/** Layout shared by the terms and privacy pages. The contact line appears when SUPPORT_CONTACT is set. */
export function LegalPage({ title, subtitle, updated, other, sections }: {
  title: string;
  subtitle: string;
  updated: string;
  other: { href: string; label: string };
  sections: { heading: string; body: ReactNode }[];
}) {
  const contact = process.env.SUPPORT_CONTACT?.trim();
  return (
    <div className="container-page py-10">
      <div className="max-w-3xl">
        <PageHeader title={title} subtitle={subtitle} eyebrow={`Last updated ${updated}`} />
        <div className="mt-8 space-y-8">
          {sections.map((s) => (
            <section key={s.heading}>
              <h2 className="text-[17px] font-semibold text-ink-900">{s.heading}</h2>
              <div className="mt-2 space-y-2 text-[15px] leading-relaxed text-ink-700 [&_ul]:list-disc [&_ul]:space-y-1.5 [&_ul]:pl-5">{s.body}</div>
            </section>
          ))}
          {contact && (
            <section>
              <h2 className="text-[17px] font-semibold text-ink-900">Contact</h2>
              <p className="mt-2 text-[15px] leading-relaxed text-ink-700">Questions or requests about this page: {contact}</p>
            </section>
          )}
        </div>
        <p className="mt-10 border-t border-ink-200 pt-5 text-sm text-ink-600">
          See also the{" "}
          <Link href={other.href} className="font-medium text-brand-800 underline underline-offset-2">
            {other.label}
          </Link>
          .
        </p>
      </div>
    </div>
  );
}
