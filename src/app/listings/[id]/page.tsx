import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { isValidObjectId } from "mongoose";
import { ChevronRight, MapPin } from "lucide-react";
import { AgentCard } from "@/components/agent-card";
import { FacilityIcon } from "@/components/facility-icon";
import { Gallery } from "@/components/gallery";
import { JsonLd } from "@/components/json-ld";
import { ListingCard } from "@/components/listing-card";
import { AreaMap } from "@/components/map";
import { PartyCard } from "@/components/party-card";
import { Notice } from "@/components/ui";
import { commuteMinutes, distanceKm, getArea } from "@/lib/areas";
import { modeOf } from "@/lib/account-mode";
import { publicAgent } from "@/lib/agent-public";
import { maxFeePercent } from "@/lib/agents";
import { getCurrentUser, isAdmin } from "@/lib/auth";
import { ELECTRICITY, ELIGIBILITY, FACILITIES, FURNISHING, GAS, LISTING_STATUS, UNIT_TYPES } from "@/lib/constants";
import { connectDB } from "@/lib/db";
import { formatBDT, formatDate, formatDateTime, formatMonth, timeAgo } from "@/lib/format";
import { feeRate, feeShares, payerText, plainFee } from "@/lib/fees";
import { computeMatch, hasPreferences, toDTO } from "@/lib/listings";
import { Conversation, Listing, Tenancy, Viewing, type ListingDoc } from "@/lib/models";
import { partyProfile } from "@/lib/people";
import { isManager as manages, managerMode, sameId } from "@/lib/roles-on-record";
import { viewingQueue } from "@/lib/tenancy";
import { trustViewFor } from "@/lib/trust";
import { ContactPanel } from "./contact-panel";

async function load(id: string) {
  if (!isValidObjectId(id)) return null;
  await connectDB();
  return Listing.findById(id).lean<ListingDoc>();
}

export async function generateMetadata({ params }: PageProps<"/listings/[id]">): Promise<Metadata> {
  const doc = await load((await params).id);
  if (!doc) return { title: "Listing not found" };
  return {
    title: `${doc.title} · ${formatBDT(doc.rent)}/month`,
    description: doc.description.slice(0, 160),
    alternates: { canonical: `/listings/${doc._id}` },
    openGraph: { images: doc.images[0]?.url ? [doc.images[0].url] : [] },
  };
}

export default async function ListingPage({ params }: PageProps<"/listings/[id]">) {
  const { id } = await params;
  const doc = await load(id);
  if (!doc) notFound();

  const user = await getCurrentUser();
  const agented = !!doc.agent;
  // The handler is whoever manages the listing: the agent where there is one, otherwise the owner.
  const isHandler = !!user && manages(doc, user._id);
  // The legal owner of an agent-managed home: may look, but the agent does the work.
  const isClientOwner = !!user && agented && sameId(doc.owner, user._id);
  const involved = isHandler || isClientOwner;
  const privileged = involved || isAdmin(user);
  // Who is looking decides what the page offers: tenant actions only in the tenant account, listing tools only in the handling account.
  const viewer = modeOf(user) ?? "guest";
  const renter = viewer === "guest" || viewer === "tenant";
  if (["awaiting_owner", "pending", "rejected"].includes(doc.status) && !privileged) notFound();

  const l = toDTO(doc, { privileged });
  const available = l.status === "live";
  const [agent, convo, similar, ownerLive, upcoming, ownerTrust, ownerProfile, queue, myTenancy] = await Promise.all([
    agented ? publicAgent(doc.agent) : null,
    user && !involved ? Conversation.findOne({ listing: doc._id, tenant: user._id, agent: doc.agent ?? null }).select("_id").lean() : null,
    Listing.find({ status: "live", _id: { $ne: doc._id }, $or: [{ area: doc.area }, { type: doc.type }] })
      .sort({ qualityScore: -1 })
      .limit(24)
      .lean<ListingDoc[]>(),
    agented ? 0 : Listing.countDocuments({ owner: doc.owner, agent: null, status: "live" }),
    user && !involved
      ? Viewing.findOne({ listing: doc._id, tenant: user._id, status: { $in: ["requested", "confirmed"] }, endsAt: { $gt: new Date() } })
          .sort({ startsAt: 1 })
          .lean()
      : null,
    agented ? null : trustViewFor(user?._id, doc.owner, "landlord"),
    // With an agent, the owner's name and profile are not published.
    agented ? null : partyProfile(doc.owner, "landlord"),
    viewingQueue(doc._id, user?._id),
    user && !involved ? Tenancy.findOne({ listing: doc._id, tenant: user._id, status: { $ne: "ended" } }).select("_id").lean() : null,
  ]);
  const fee = agented ? plainFee(doc.agentFee) : null;
  const charge = fee ? { rate: feeRate(fee), payer: payerText(fee), ...feeShares(fee, doc.rent, maxFeePercent()) } : null;
  const handler = agented ? "agent" : "owner";
  if (!involved && available) await Listing.updateOne({ _id: doc._id }, { $inc: { "stats.views": 1 } });

  const prefs = hasPreferences(user?.preferences) ? user!.preferences : null;
  const match = prefs && renter ? computeMatch(l, prefs) : null;
  const work = getArea(prefs?.workArea);
  const commute = work ? commuteMinutes(distanceKm(work, l)) : null;
  const favs = new Set((user?.favourites ?? []).map(String));
  const similarSorted = similar
    .map((d) => toDTO(d))
    .sort((a, b) => Number(b.area === l.area) - Number(a.area === l.area) || Math.abs(a.rent - l.rent) - Math.abs(b.rent - l.rent))
    .slice(0, 4);

  const facts = [
    l.bedrooms > 0 && { label: "Bedrooms", value: l.bedrooms },
    l.bathrooms > 0 && { label: "Bathrooms", value: l.bathrooms },
    l.sizeSqft && { label: "Size", value: `${l.sizeSqft.toLocaleString("en-IN")} sq ft` },
    l.floor !== null && { label: "Floor", value: l.floor === 0 ? "Ground" : `${l.floor}${l.totalFloors ? ` of ${l.totalFloors}` : ""}` },
    { label: "Furnishing", value: FURNISHING[l.furnishing] },
    { label: "Available", value: formatMonth(l.availableFrom) },
  ].filter(Boolean) as { label: string; value: string | number }[];

  return (
    <div className="container-page pb-10 pt-6">
      {available && (
        <JsonLd
          data={{
            "@context": "https://schema.org",
            "@type": "Product",
            name: l.title,
            description: doc.description.slice(0, 500),
            ...(doc.images[0]?.url && { image: new URL(doc.images[0].url, process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000").href }),
            category: UNIT_TYPES[l.type],
            offers: { "@type": "Offer", price: l.rent, priceCurrency: "BDT", availability: "https://schema.org/InStock", areaServed: `${l.areaName}, Dhaka` },
          }}
        />
      )}
      {/* Breadcrumb */}
      <nav className="flex items-center gap-1 text-[13px] text-ink-500" aria-label="Breadcrumb">
        <Link href="/search" className="hover:text-ink-900">Search</Link>
        <ChevronRight className="h-3.5 w-3.5" />
        <Link href={`/search?area=${l.area}`} className="hover:text-ink-900">{l.areaName}</Link>
        <ChevronRight className="h-3.5 w-3.5" />
        <span className="truncate text-ink-700">{UNIT_TYPES[l.type]}</span>
      </nav>

      {myTenancy && viewer === "tenant" && (
        <Notice tone="brand" className="mt-4" title="This is your home">
          You rent this home through ToLet Dhaka. <Link href="/my-home" className="link">Go to My home</Link> for your agreement, rent dates and moving out.
        </Notice>
      )}
      {isClientOwner && viewer === "landlord" && (
        <Notice tone="brand" className="mt-4" title="An agent manages this listing for you">
          {agent?.name ?? "Your agent"} answers tenants and arranges visits. <Link href="/dashboard#agents" className="link">See the arrangement</Link>.
        </Notice>
      )}
      {l.status !== "live" && !myTenancy && (
        <Notice tone={privileged ? "neutral" : "amber"} className="mt-4">
          {privileged
            ? `Status: ${LISTING_STATUS[l.status]}. ${l.status === "pending" ? "Only you and moderators can see this page until it is approved." : l.status === "awaiting_owner" ? "It goes live only after the owner confirms." : ""}`
            : l.status === "rented"
              ? "This home has been rented. Similar homes are below."
              : "This home is no longer available. Similar homes are below."}
        </Notice>
      )}

      <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-ink-500">
            <span className="font-medium text-ink-700">{UNIT_TYPES[l.type]}</span>
            <span>·</span>
            <span>{agented ? `Managed by ${agent?.name ?? "an agent"}` : "Listed by the owner"}</span>
            {l.negotiable && (
              <>
                <span>·</span>
                <span>Rent negotiable</span>
              </>
            )}
          </div>
          <h1 className="mt-2 font-serif text-[30px] leading-[1.15] tracking-[-0.01em] text-ink-900 sm:text-[38px]">{l.title}</h1>
          <p className="mt-2 flex items-center gap-1.5 text-[15px] text-ink-600">
            <MapPin className="h-4 w-4 text-ink-500" />
            {[l.buildingName, l.houseNo, l.road, l.block && `Block ${l.block}`, l.areaName].filter(Boolean).join(", ")}
            <span className="font-bangla text-ink-500 max-sm:hidden">· {l.areaNameBn}</span>
          </p>
          {l.landmark && <p className="mt-1 pl-[22px] text-sm text-ink-500">Near {l.landmark.replace(/^near\s+/i, "")}</p>}
        </div>
        <div className="num shrink-0 text-[13px] text-ink-500">
          {l.publishedAt ? `Updated ${timeAgo(l.publishedAt)}` : `Created ${formatDate(l.createdAt)}`} · {l.stats.views.toLocaleString("en-IN")} views
        </div>
      </div>

      <div className="mt-6">
        <Gallery images={l.images} title={l.title} />
      </div>

      <div className="mt-10 grid gap-12 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="min-w-0 space-y-12">
          {/* Key facts */}
          <dl className="grid grid-cols-2 border-y border-ink-200 sm:grid-cols-3">
            {facts.map((f, i) => (
              <div key={f.label} className={`py-4 ${i % 3 !== 0 ? "sm:border-l sm:border-ink-200 sm:pl-5" : ""} ${i % 2 !== 0 ? "max-sm:border-l max-sm:border-ink-200 max-sm:pl-4" : ""} ${i >= 3 ? "sm:border-t sm:border-ink-200" : ""} ${i >= 2 ? "max-sm:border-t max-sm:border-ink-200" : ""}`}>
                <dt className="text-[13px] text-ink-500">{f.label}</dt>
                <dd className="num mt-0.5 text-[17px] font-medium text-ink-900">{f.value}</dd>
              </div>
            ))}
          </dl>

          {match && (
            <div className="border-l-2 border-brand-600 pl-4">
              <div className="text-sm font-medium text-ink-900">{match.score}% match with your preferences</div>
              <div className="mt-0.5 text-sm text-ink-600">
                {match.reasons.length ? match.reasons.join(" · ") : "Partly fits what you are looking for"}
                {commute && work ? ` · about ${commute} min to ${work.name} by car` : ""}
              </div>
            </div>
          )}

          <Section title="About this home">
            <p className="max-w-prose whitespace-pre-line text-[15.5px] leading-[1.75] text-ink-700">{l.description || "No description has been added."}</p>
          </Section>

          {l.facilities.length > 0 && (
            <Section title="Facilities">
              <ul className="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-3">
                {l.facilities.map((f) => (
                  <li key={f} className="flex items-center gap-2.5 text-[15px] text-ink-800">
                    <FacilityIcon k={f} className="h-[18px] w-[18px] text-ink-500" />
                    {FACILITIES[f]}
                  </li>
                ))}
              </ul>
            </Section>
          )}

          <Section title="Terms">
            <dl className="grid gap-x-10 sm:grid-cols-2">
              <div className="kv">
                <dt>Who can rent</dt>
                <dd>{l.eligibility.length ? l.eligibility.map((e) => ELIGIBILITY[e]).join(", ") : "Anyone"}</dd>
              </div>
              <div className="kv">
                <dt>Pets</dt>
                <dd>{l.petsAllowed ? "Allowed" : "Not allowed"}</dd>
              </div>
              <div className="kv">
                <dt>Minimum stay</dt>
                <dd>{l.minStayMonths} months</dd>
              </div>
              <div className="kv">
                <dt>Advance</dt>
                <dd className="num">{l.advanceMonths ? `${l.advanceMonths} months (${formatBDT(l.rent * l.advanceMonths)})` : "None"}</dd>
              </div>
              <div className="kv">
                <dt>Cooking gas</dt>
                <dd>{GAS[l.gas]}</dd>
              </div>
              <div className="kv">
                <dt>Electricity</dt>
                <dd>{ELECTRICITY[l.electricity]}</dd>
              </div>
            </dl>
          </Section>

          <Section title="Location">
            <div className="h-80 overflow-hidden rounded-lg border border-ink-200">
              <AreaMap lat={l.lat} lng={l.lng} exact={l.exactLocation} />
            </div>
            <p className="mt-3 text-[13px] text-ink-500">
              {l.exactLocation
                ? "Exact pin, visible only to those handling this listing and moderators."
                : `Approximate location in ${l.areaName}. The ${handler} shares the house number once you get in touch.`}
            </p>
          </Section>

          <Section title={agented ? "About the agent" : "About the owner"}>
            {agent ? (
              <>
                <AgentCard agent={agent} />
                <p className="mt-3 max-w-prose text-[13px] leading-relaxed text-ink-500">
                  The agent arranges visits and answers questions for the owner. The agreement is between you and the owner.
                </p>
              </>
            ) : ownerProfile ? (
              <PartyCard
                profile={ownerProfile}
                role="landlord"
                trust={user && !involved ? ownerTrust : null}
                extra={
                  <p className="mt-3 text-[13px] text-ink-500">
                    {ownerLive} live {ownerLive === 1 ? "listing" : "listings"}
                    {!user && " · Log in to see reviews from previous tenants"}
                  </p>
                }
              />
            ) : null}
          </Section>
        </div>

        <aside className="lg:sticky lg:top-24 lg:self-start">
          <ContactPanel
            listingId={l.id}
            title={l.title}
            rent={l.rent}
            serviceCharge={l.serviceCharge}
            utilityEstimate={l.utilityEstimate}
            totalMonthlyCost={l.totalMonthlyCost}
            advanceMonths={l.advanceMonths}
            negotiable={l.negotiable}
            allowCall={l.allowCall}
            callFrom={l.callFrom}
            callTo={l.callTo}
            eligibility={l.eligibility}
            signedIn={!!user}
            isHandler={isHandler}
            isClientOwner={isClientOwner}
            handlerMode={managerMode(doc)}
            agentName={agented ? (agent?.name ?? "the agent") : null}
            charge={charge}
            viewer={viewer}
            saved={favs.has(l.id)}
            conversationId={convo ? String(convo._id) : null}
            userName={user?.name ?? ""}
            defaultHousehold={(prefs?.householdType as never) ?? null}
            available={available}
            queue={queue}
            upcomingViewing={
              upcoming
                ? { when: formatDateTime(upcoming.startsAt), status: upcoming.status as "requested" | "confirmed" }
                : null
            }
          />
          <p className="mt-4 px-1 text-[13px] leading-relaxed text-ink-500">
            {agented
              ? "Visit in daylight, ask to see the owner’s ownership papers or a utility bill, and pay nothing to anyone before you and the owner have signed the agreement here."
              : "Visit in daylight, ask to see the owner’s ownership papers or a utility bill, and sign the agreement here before paying any advance."}
          </p>
        </aside>
      </div>

      {similarSorted.length > 0 && (
        <section className="mt-16">
          <h2 className="font-serif text-[26px] tracking-[-0.01em] text-ink-900">Similar homes nearby</h2>
          <div className="mt-6 grid gap-x-5 gap-y-9 sm:grid-cols-2 lg:grid-cols-4">
            {similarSorted.map((s) => (
              <ListingCard key={s.id} l={s} saved={favs.has(s.id)} match={prefs && renter ? computeMatch(s, prefs) : null} canSave={renter} compact />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="mb-4 text-[19px] font-semibold tracking-[-0.01em] text-ink-900">{title}</h2>
      {children}
    </section>
  );
}
