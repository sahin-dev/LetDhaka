import type { Metadata } from "next";
import Link from "next/link";
import { AlertTriangle } from "lucide-react";
import { EmptyState, Notice } from "@/components/ui";
import { pageOf, type AdminSearchParams } from "@/lib/admin";
import { requireAdmin } from "@/lib/auth";
import { ADMIN_SLA_HOURS } from "@/lib/constants";
import { formatDate, formatPhone, timeAgo } from "@/lib/format";
import { User } from "@/lib/models";
import { IdentityActions, RevealNid } from "../actions";
import { AdminHeader, Age, Pager } from "../admin-ui";

export const metadata: Metadata = { title: "ID checks" };

const DOC_LABELS = ["Front of card", "Back of card", "Selfie with card"];
const sameName = (a: string, b: string) => a.toLowerCase().replace(/[^a-zঀ-৿]/g, "") === b.toLowerCase().replace(/[^a-zঀ-৿]/g, "");

export default async function IdentityQueue({ searchParams }: { searchParams: AdminSearchParams }) {
  await requireAdmin();
  const { page, skip, limit } = pageOf(await searchParams);
  const filter = { "identity.status": "pending" };
  const [people, total] = await Promise.all([
    User.find(filter)
      .select("name phone createdAt phoneVerifiedAt roles identity.fullName identity.dateOfBirth identity.nidLast4 identity.documents identity.submittedAt")
      .sort({ "identity.submittedAt": 1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    User.countDocuments(filter),
  ]);

  return (
    <>
      <AdminHeader
        title="National ID checks"
        subtitle={`Compare the photos with the details. Verify only if the name, number and date of birth match the card and the selfie matches the photo on it. Target: ${ADMIN_SLA_HOURS.identity} hours.`}
      />
      <Notice className="mt-5" tone="neutral">
        NID numbers are encrypted. Each time you show one, it is written to the activity log. Do not copy numbers or photos out of the console.
      </Notice>
      {people.length === 0 ? (
        <EmptyState className="mt-6" title="No ID checks waiting" />
      ) : (
        <ul className="mt-5 space-y-3">
          {people.map((u) => {
            const id = u.identity!;
            const docs = (id.documents ?? []) as string[];
            const mismatch = !!u.name && !!id.fullName && !sameName(u.name, id.fullName);
            return (
              <li key={String(u._id)} className="card flex flex-col gap-5 p-5 xl:flex-row">
                <div className="flex flex-wrap gap-2">
                  {docs.length === 0 && <div className="flex h-36 w-56 items-center justify-center rounded-lg border border-dashed border-ink-300 text-xs text-ink-500">No photos uploaded</div>}
                  {docs.map((d, i) => (
                    <a key={d} href={`/api/media/${d}`} target="_blank" rel="noreferrer" className="group block">
                      <span className="block h-36 w-52 overflow-hidden rounded-lg border border-ink-200 bg-ink-100">
                        <img src={`/api/media/${d}`} alt={DOC_LABELS[i] ?? "ID document"} className="h-full w-full object-cover transition-transform group-hover:scale-105" />
                      </span>
                      <span className="mt-1 block text-xs text-ink-500">{DOC_LABELS[i] ?? "Document"} · open full size</span>
                    </a>
                  ))}
                </div>
                <div className="min-w-0 flex-1">
                  <Age since={id.submittedAt} slaHours={ADMIN_SLA_HOURS.identity} />
                  <dl className="mt-2 text-sm">
                    <div className="kv">
                      <dt>Name on card</dt>
                      <dd>{id.fullName}</dd>
                    </div>
                    <div className="kv">
                      <dt>NID number</dt>
                      <dd>
                        <RevealNid userId={String(u._id)} last4={id.nidLast4 ?? ""} />
                      </dd>
                    </div>
                    <div className="kv">
                      <dt>Date of birth</dt>
                      <dd>{id.dateOfBirth ? formatDate(`${id.dateOfBirth}T06:00:00Z`) : "—"}</dd>
                    </div>
                    <div className="kv">
                      <dt>Account</dt>
                      <dd>
                        <Link href={`/admin/users/${u._id}`} className="hover:underline">
                          {u.name || "No name"}
                        </Link>{" "}
                        · {formatPhone(u.phone)}
                      </dd>
                    </div>
                    <div className="kv">
                      <dt>Member since</dt>
                      <dd>
                        {formatDate(u.createdAt)} · submitted {id.submittedAt ? timeAgo(id.submittedAt) : "—"}
                      </dd>
                    </div>
                  </dl>
                  {mismatch && (
                    <p className="mt-2 flex items-center gap-1.5 text-[13px] font-medium text-amber-800">
                      <AlertTriangle className="h-3.5 w-3.5" /> The account name differs from the name on the card.
                    </p>
                  )}
                </div>
                <IdentityActions userId={String(u._id)} name={u.name || id.fullName || "This person"} />
              </li>
            );
          })}
        </ul>
      )}
      <Pager page={page} total={total} basePath="/admin/identity" params={{}} />
    </>
  );
}
