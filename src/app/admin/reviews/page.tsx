import type { Metadata } from "next";
import Link from "next/link";
import { Star } from "lucide-react";
import { Badge, EmptyState } from "@/components/ui";
import { pageOf, param, type AdminSearchParams } from "@/lib/admin";
import { requireAdmin } from "@/lib/auth";
import { formatPhone, timeAgo } from "@/lib/format";
import type { MongoQuery } from "@/lib/listings";
import { Review, User } from "@/lib/models";
import { ReviewModeration } from "../actions";
import { AdminHeader, FilterBar, Pager } from "../admin-ui";

export const metadata: Metadata = { title: "Reviews" };

export default async function AdminReviews({ searchParams }: { searchParams: AdminSearchParams }) {
  await requireAdmin();
  const sp = await searchParams;
  const { page, skip, limit } = pageOf(sp);
  const status = param(sp, "status");
  const rating = param(sp, "rating");
  const about = param(sp, "about");

  const filter: MongoQuery = {};
  if (["published", "hidden"].includes(status)) filter.status = status;
  if (rating === "low") filter.rating = { $lte: 2 };
  if (["tenant", "landlord"].includes(about)) filter.revieweeRole = about;
  const [reviews, total] = await Promise.all([Review.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(), Review.countDocuments(filter)]);
  const people = await User.find({ _id: { $in: reviews.flatMap((r) => [r.reviewer, r.reviewee]) } }).select("name phone").lean();
  const pMap = new Map(people.map((p) => [String(p._id), p.name || formatPhone(p.phone)]));

  return (
    <>
      <AdminHeader
        title="Reviews"
        subtitle="Private reviews left after a signed tenancy. They are double-blind: the person reviewed never sees them. Hide only reviews that break the rules; a negative review is not a reason."
      />
      <FilterBar
        action="/admin/reviews"
        selects={[
          { name: "status", label: "Status", value: status, options: [{ value: "", label: "All reviews" }, { value: "published", label: "Published" }, { value: "hidden", label: "Hidden" }] },
          { name: "rating", label: "Rating", value: rating, options: [{ value: "", label: "Any rating" }, { value: "low", label: "1–2 stars" }] },
          { name: "about", label: "About", value: about, options: [{ value: "", label: "Tenants and owners" }, { value: "tenant", label: "About tenants" }, { value: "landlord", label: "About owners" }] },
        ]}
      />
      {reviews.length === 0 ? (
        <EmptyState className="mt-5" title="No reviews match these filters" />
      ) : (
        <ul className="mt-5 divide-y divide-ink-100 rounded-xl border border-ink-200 bg-white">
          {reviews.map((r) => (
            <li key={String(r._id)} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-start">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <span className="inline-flex items-center gap-0.5" aria-label={`${r.rating} out of 5`}>
                    {Array.from({ length: 5 }, (_, i) => (
                      <Star key={i} className={`h-3.5 w-3.5 ${i < r.rating ? "fill-amber-400 text-amber-400" : "text-ink-300"}`} />
                    ))}
                  </span>
                  {r.status === "hidden" && <Badge tone="red">Hidden</Badge>}
                  <span className="text-xs text-ink-500">{timeAgo(r.createdAt)}</span>
                </div>
                <p className="mt-1.5 text-sm text-ink-600">
                  <Link href={`/admin/users/${r.reviewer}`} className="font-medium text-ink-900 hover:underline">
                    {pMap.get(String(r.reviewer)) ?? "A member"}
                  </Link>{" "}
                  about {r.revieweeRole === "landlord" ? "owner" : "tenant"}{" "}
                  <Link href={`/admin/users/${r.reviewee}`} className="font-medium text-ink-900 hover:underline">
                    {pMap.get(String(r.reviewee)) ?? "a member"}
                  </Link>
                  {r.area ? ` · ${r.area}` : ""}
                  {r.tenancyMonths ? ` · ${r.tenancyMonths}-month tenancy` : ""}
                </p>
                {r.comment ? <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-ink-800">“{r.comment}”</p> : <p className="mt-2 text-sm italic text-ink-400">No written comment</p>}
                {r.status === "hidden" && r.moderationNote && <p className="mt-1.5 text-xs text-red-700">Hidden: {r.moderationNote}</p>}
              </div>
              <div className="shrink-0">
                <ReviewModeration reviewId={String(r._id)} hidden={r.status === "hidden"} />
              </div>
            </li>
          ))}
        </ul>
      )}
      <Pager page={page} total={total} basePath="/admin/reviews" params={{ status, rating, about }} />
    </>
  );
}
