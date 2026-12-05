import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { HeroSearch } from "@/components/hero-search";
import { ListingCard } from "@/components/listing-card";
import { ButtonLink } from "@/components/ui";
import { getArea } from "@/lib/areas";
import { redirect } from "next/navigation";
import { MODE_HOME, modeOf } from "@/lib/account-mode";
import { getCurrentUser } from "@/lib/auth";
import { connectDB } from "@/lib/db";
import { FREE_LISTING_LIMIT } from "@/lib/constants";
import { formatBDT } from "@/lib/format";
import { expireStale, toDTO } from "@/lib/listings";
import { Listing, Tenancy, type ListingDoc } from "@/lib/models";

export default async function HomePage() {
  await connectDB();
  // The home page is the tenant account's front door; owner and admin accounts start on their own home.
  const user = await getCurrentUser();
  const mode = modeOf(user);
  if (mode && mode !== "tenant") redirect(MODE_HOME[mode]);
  await expireStale();
  const [latest, areaStats, liveCount, rentedCount] = await Promise.all([
    Listing.find({ status: "live" }).sort({ publishedAt: -1 }).limit(8).lean<ListingDoc[]>(),
    Listing.aggregate<{ _id: string; count: number; minRent: number; median: number[] }>([
      { $match: { status: "live" } },
      { $group: { _id: "$area", count: { $sum: 1 }, minRent: { $min: "$rent" }, median: { $push: "$rent" } } },
      { $sort: { count: -1 } },
      { $limit: 10 },
    ]),
    Listing.countDocuments({ status: "live" }),
    Tenancy.countDocuments({}),
  ]);
  const favs = new Set((user?.favourites ?? []).map(String));
  const photos = latest.flatMap((l) => l.images.slice(0, 1).map((i) => i.url)).slice(0, 3);

  return (
    <>
      {/* Hero */}
      <section className="border-b border-ink-200">
        <div className="container-page grid gap-12 pb-16 pt-14 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)] lg:gap-16 lg:pb-20 lg:pt-20">
          <div className="flex flex-col justify-center">
            <p className="num text-[13px] text-ink-500">
              {liveCount.toLocaleString("en-IN")} homes available in Dhaka today
            </p>
            <h1 className="mt-4 font-serif text-[42px] leading-[1.05] tracking-[-0.02em] text-ink-900 sm:text-[58px]">
              Rent your next home in Dhaka, <em className="text-brand-700">start to finish</em> in one place.
            </h1>
            <p className="mt-5 max-w-xl text-[17px] leading-relaxed text-ink-600">
              See the full monthly cost before you call. Book a visit, sign the agreement online, and keep it safe for the whole tenancy.
              <span className="mt-1 block font-bangla text-ink-500">ঢাকায় বাসা খোঁজা এখন সহজ।</span>
            </p>
            <div className="mt-9">
              <HeroSearch />
            </div>
          </div>

          {photos.length >= 3 && (
            <div className="hidden grid-cols-5 grid-rows-6 gap-3 lg:grid" aria-hidden>
              <div className="col-span-3 row-span-6 overflow-hidden rounded-lg bg-ink-200">
                <img src={photos[0].replace("w=1400", "w=900")} alt="" className="h-full w-full object-cover" />
              </div>
              <div className="col-span-2 row-span-3 overflow-hidden rounded-lg bg-ink-200">
                <img src={photos[1].replace("w=1400", "w=600")} alt="" className="h-full w-full object-cover" />
              </div>
              <div className="col-span-2 row-span-3 overflow-hidden rounded-lg bg-ink-200">
                <img src={photos[2].replace("w=1400", "w=600")} alt="" className="h-full w-full object-cover" />
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Latest */}
      <section className="container-page mt-16">
        <SectionHead title="Just listed" href="/search?sort=newest" cta="See all new homes" />
        <div className="mt-6 grid gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-4">
          {latest.map((d) => (
            <ListingCard key={String(d._id)} l={toDTO(d)} saved={favs.has(String(d._id))} />
          ))}
        </div>
      </section>

      {/* Areas */}
      <section className="container-page mt-20">
        <SectionHead title="Rent by area" href="/search" cta="All areas" />
        <div className="mt-6 grid border-t border-ink-200 sm:grid-cols-2 sm:gap-x-12">
          {areaStats.map((s) => {
            const a = getArea(s._id);
            if (!a) return null;
            const sorted = [...s.median].sort((x, y) => x - y);
            const median = sorted[Math.floor(sorted.length / 2)];
            return (
              <Link key={s._id} href={`/search?area=${s._id}`} className="group flex items-baseline justify-between gap-4 border-b border-ink-200 py-4">
                <span className="min-w-0">
                  <span className="text-[17px] font-medium text-ink-900 group-hover:underline">{a.name}</span>
                  <span className="ml-2 font-bangla text-sm text-ink-500">{a.nameBn}</span>
                </span>
                <span className="num shrink-0 text-right text-[13px] text-ink-500">
                  {s.count} {s.count === 1 ? "home" : "homes"} · typically <span className="font-medium text-ink-900">{formatBDT(median)}</span>
                </span>
              </Link>
            );
          })}
        </div>
      </section>

      {/* How it works */}
      <section className="container-page mt-24">
        <div className="max-w-2xl">
          <h2 className="font-serif text-[34px] leading-tight tracking-[-0.01em] text-ink-900">From the first search to the keys</h2>
          <p className="mt-3 text-[16px] leading-relaxed text-ink-600">Every step happens here, so nothing is lost in phone calls and nobody can change the terms after you agree.</p>
        </div>
        <ol className="mt-10 grid gap-px overflow-hidden rounded-xl border border-ink-200 bg-ink-200 sm:grid-cols-2 lg:grid-cols-5">
          {[
            { t: "Search", d: "Filter by area, budget and who can rent. Every listing shows rent, service charge and utilities." },
            { t: "Book a viewing", d: "Pick a free time to visit the home. You can see how many people are ahead of you." },
            { t: "Check each other", d: "Phone and National ID checks for both sides, and private reviews from earlier tenancies with ToLet Plus." },
            { t: "Sign online", d: "The owner prepares the agreement, you review it, and both sign with a code sent to your phone." },
            { t: "Move in", d: "The home leaves search. Your agreement, rent dates and notice period stay in My home." },
          ].map((s, i) => (
            <li key={s.t} className="bg-white p-6">
              <span className="num font-serif text-[28px] leading-none text-ink-300">{String(i + 1).padStart(2, "0")}</span>
              <h3 className="mt-5 font-medium text-ink-900">{s.t}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-ink-600">{s.d}</p>
            </li>
          ))}
        </ol>
      </section>

      {/* Owners */}
      <section className="container-page mt-24">
        <div className="grid overflow-hidden rounded-xl bg-ink-900 text-white lg:grid-cols-2">
          <div className="p-8 sm:p-12">
            <p className="text-[13px] text-ink-500">For owners</p>
            <h2 className="mt-3 font-serif text-[34px] leading-tight tracking-[-0.01em]">Let your flat to someone you have checked.</h2>
            <p className="mt-4 max-w-md text-[15px] leading-relaxed text-ink-300">
              Listing is free. Set the hours you are available for viewings, see each tenant’s verification before you reply, and send a ready-made agreement from your dashboard.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <ButtonLink href="/dashboard/listings/new" variant="secondary" size="lg" className="border-transparent">
                List a property
              </ButtonLink>
              <ButtonLink href="/plans" variant="ghost" size="lg" className="text-white hover:bg-white/10 hover:text-white">
                About ToLet Plus
              </ButtonLink>
            </div>
          </div>
          <dl className="grid grid-cols-2 border-t border-white/10 lg:border-l lg:border-t-0">
            {[
              { k: "Free", v: `to list, up to ${Number(process.env.FREE_LISTING_LIMIT ?? FREE_LISTING_LIMIT)} homes at a time` },
              { k: "2 checks", v: "phone and National ID shown on every tenant" },
              { k: "1 link", v: "agreement prepared, reviewed and signed online" },
              { k: rentedCount.toLocaleString("en-IN"), v: rentedCount === 1 ? "tenancy signed on ToLet Dhaka" : "tenancies signed on ToLet Dhaka" },
            ].map((x, i) => (
              <div key={x.v} className={`p-8 ${i % 2 === 1 ? "border-l border-white/10" : ""} ${i >= 2 ? "border-t border-white/10" : ""}`}>
                <dt className="num font-serif text-[32px] leading-none">{x.k}</dt>
                <dd className="mt-2 text-sm leading-relaxed text-ink-500">{x.v}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      {/* Personalised */}
      <section className="container-page mt-20">
        <div className="flex flex-col items-start justify-between gap-6 border-y border-ink-200 py-10 sm:flex-row sm:items-center">
          <div>
            <h2 className="text-[19px] font-semibold tracking-[-0.01em] text-ink-900">Tell us what you need, and we will rank every home for you</h2>
            <p className="mt-1.5 max-w-2xl text-[15px] text-ink-600">Budget, who is moving and where you work. Each match shows the reasons, so you know why it was suggested.</p>
          </div>
          <ButtonLink href="/preferences" variant="secondary" size="lg" className="shrink-0">
            Set my preferences <ArrowRight className="h-4 w-4" />
          </ButtonLink>
        </div>
      </section>
    </>
  );
}

function SectionHead({ title, href, cta }: { title: string; href: string; cta: string }) {
  return (
    <div className="flex items-end justify-between gap-4">
      <h2 className="font-serif text-[30px] leading-tight tracking-[-0.01em] text-ink-900">{title}</h2>
      <Link href={href} className="hidden shrink-0 items-center gap-1 text-sm font-medium text-ink-700 hover:text-ink-900 sm:inline-flex">
        {cta} <ArrowRight className="h-4 w-4" />
      </Link>
    </div>
  );
}
