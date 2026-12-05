"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition, type ReactNode } from "react";
import {
  BellPlus,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  List,
  LocateFixed,
  Map as MapIcon,
  SearchX,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { AreaCombobox } from "@/components/area-combobox";
import { ListingCard } from "@/components/listing-card";
import { ListingsMap } from "@/components/map";
import { Button, EmptyState, buttonClass, cn } from "@/components/ui";
import { ELIGIBILITY, ELIGIBILITY_KEYS, FACILITIES, FACILITY_KEYS, UNIT_TYPES, UNIT_TYPE_KEYS, type Facility } from "@/lib/constants";
import { filtersToQuery, type SearchFilters, type SortKey } from "@/lib/filters";
import { formatBDT } from "@/lib/format";
import type { ListingDTO, Match } from "@/lib/listings";

type Props = {
  filters: SearchFilters;
  title: string;
  items: { l: ListingDTO; match: Match | null }[];
  total: number;
  pages: number;
  favourites: string[];
  signedIn: boolean;
  personalized: boolean;
};

function Popover({ label, active, children, align = "left" }: { label: ReactNode; active?: boolean; children: (close: () => void) => ReactNode; align?: "left" | "right" }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const h = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    const k = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      trigger.current?.focus();
    };
    document.addEventListener("mousedown", h);
    document.addEventListener("keydown", k);
    return () => {
      document.removeEventListener("mousedown", h);
      document.removeEventListener("keydown", k);
    };
  }, [open]);
  return (
    <div className="relative" ref={ref}>
      <button
        ref={trigger}
        onClick={() => setOpen((o) => !o)}
        className={cn(
          "inline-flex h-10 items-center gap-1.5 whitespace-nowrap rounded-full border px-4 text-sm font-medium transition",
          active ? "border-ink-900 bg-ink-900 text-white" : "border-ink-200 bg-white text-ink-800 hover:border-ink-300",
        )}
        aria-expanded={open}
      >
        {label}
        <ChevronDown className={cn("h-4 w-4 transition", open && "rotate-180")} />
      </button>
      {open && (
        <div className={cn("absolute top-12 z-30 w-80 animate-fade-in rounded-2xl border border-ink-200 bg-white p-5 shadow-lift", align === "right" ? "right-0" : "left-0")}>
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  );
}

export function SearchView({ filters, title, items, total, pages, favourites, signedIn, personalized }: Props) {
  const router = useRouter();
  const path = usePathname();
  const [pending, startTransition] = useTransition();
  const [showMap, setShowMap] = useState(true);
  const [mobileMap, setMobileMap] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [hovered, setHovered] = useState<string | null>(null);
  const favs = useMemo(() => new Set(favourites), [favourites]);

  const apply = (patch: Partial<SearchFilters>) => {
    const next = { ...filters, ...patch, page: patch.page ?? 1 };
    startTransition(() => router.push(`${path}?${filtersToQuery(next)}`, { scroll: patch.page !== undefined }));
  };

  const activeCount =
    filters.facilities.length + [filters.furnished, filters.ownerOnly, filters.pets, filters.availableBy, filters.baths].filter(Boolean).length;
  const anyFilter = filtersToQuery({ ...filters, sort: "recommended", page: 1 }) !== "";

  const saveSearch = async () => {
    if (!signedIn) {
      router.push(`/login?next=${encodeURIComponent(`${path}?${filtersToQuery(filters)}`)}`);
      return;
    }
    const res = await fetch("/api/saved-searches", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query: filtersToQuery(filters) }),
    });
    const data = await res.json();
    if (!res.ok) return toast.error(data.error);
    toast.success("Search saved", { description: "We'll notify you when a new home matches." });
  };

  const nearMe = () => {
    navigator.geolocation?.getCurrentPosition(
      (p) => apply({ near: { lat: p.coords.latitude, lng: p.coords.longitude, km: 3 }, area: undefined, sort: "nearest" }),
      () => toast.error("Allow location access to search near you."),
    );
  };

  const points = items.map(({ l }) => ({ id: l.id, lat: l.lat, lng: l.lng, price: l.rent, title: l.title }));

  return (
    <div>
      {/* Filter bar */}
      <div className="sticky top-[60px] z-30 border-b border-ink-200/70 bg-white/95 backdrop-blur">
        <div className="flex flex-wrap items-center gap-2 px-4 py-3 sm:px-6 lg:px-8">
          <AreaCombobox
            value={filters.area ?? null}
            onChange={(area) => apply({ area: area ?? undefined, near: undefined, q: undefined })}
            className="w-56 shrink-0"
            inputClassName="h-10 rounded-full"
            placeholder="Any area"
          />
          <button onClick={nearMe} className={cn("inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full border px-4 text-sm font-medium", filters.near ? "border-ink-900 bg-ink-900 text-white" : "border-ink-200 bg-white text-ink-800 hover:border-ink-300")}>
            <LocateFixed className="h-4 w-4" /> {filters.near ? `Within ${filters.near.km} km` : "Near me"}
          </button>

          <Popover label={filters.type ? UNIT_TYPES[filters.type] : "Home type"} active={!!filters.type}>
            {(close) => (
              <div className="grid grid-cols-2 gap-2">
                <button className="chip justify-center" data-active={!filters.type} onClick={() => (apply({ type: undefined }), close())}>
                  Any
                </button>
                {UNIT_TYPE_KEYS.map((t) => (
                  <button key={t} className="chip justify-center" data-active={filters.type === t} onClick={() => (apply({ type: t }), close())}>
                    {UNIT_TYPES[t]}
                  </button>
                ))}
              </div>
            )}
          </Popover>

          <Popover
            label={filters.minRent || filters.maxRent ? `${filters.minRent ? formatBDT(filters.minRent) : "৳0"} – ${filters.maxRent ? formatBDT(filters.maxRent) : "Any"}` : "Rent"}
            active={!!(filters.minRent || filters.maxRent)}
          >
            {(close) => <PriceForm filters={filters} onApply={(p) => (apply(p), close())} />}
          </Popover>

          <Popover label={filters.beds ? `${filters.beds}+ beds` : "Bedrooms"} active={!!filters.beds}>
            {(close) => (
              <div className="flex gap-2">
                {[0, 1, 2, 3, 4].map((b) => (
                  <button key={b} className="chip flex-1 justify-center" data-active={(filters.beds ?? 0) === b} onClick={() => (apply({ beds: b || undefined }), close())}>
                    {b === 0 ? "Any" : `${b}+`}
                  </button>
                ))}
              </div>
            )}
          </Popover>

          <Popover label={filters.for ? ELIGIBILITY[filters.for] : "Who's moving"} active={!!filters.for}>
            {(close) => (
              <div className="flex flex-col gap-1">
                <p className="mb-2 text-sm text-ink-500">Show homes where the owner accepts:</p>
                {[undefined, ...ELIGIBILITY_KEYS].map((k) => (
                  <button
                    key={k ?? "any"}
                    onClick={() => (apply({ for: k }), close())}
                    className={cn("rounded-xl px-3 py-2.5 text-left text-sm font-medium transition hover:bg-ink-50", filters.for === k && "bg-brand-50 text-brand-800")}
                  >
                    {k ? ELIGIBILITY[k] : "Anyone"}
                  </button>
                ))}
              </div>
            )}
          </Popover>

          <button
            onClick={() => setMoreOpen(true)}
            className={cn("inline-flex h-10 shrink-0 items-center gap-2 rounded-full border px-4 text-sm font-medium", activeCount ? "border-ink-900 bg-ink-900 text-white" : "border-ink-200 bg-white text-ink-800 hover:border-ink-300")}
          >
            <SlidersHorizontal className="h-4 w-4" /> Filters{activeCount ? ` · ${activeCount}` : ""}
          </button>

          {anyFilter && (
            <Link href="/search" className="shrink-0 px-2 text-sm font-semibold text-ink-600 underline-offset-4 hover:text-ink-900 hover:underline">
              Clear all
            </Link>
          )}

          <div className="ml-auto hidden shrink-0 items-center gap-2 lg:flex">
            <button onClick={() => setShowMap((m) => !m)} className={buttonClass({ variant: "secondary", size: "sm" }, "rounded-full")}>
              {showMap ? <List className="h-4 w-4" /> : <MapIcon className="h-4 w-4" />}
              {showMap ? "Hide map" : "Show map"}
            </button>
          </div>
        </div>
      </div>

      <div className={cn("relative", showMap && "lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,42%)]")}>
        {/* Results */}
        <div className={cn("px-4 py-6 transition-opacity sm:px-6 lg:px-8", pending && "pointer-events-none opacity-50")}>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h1 className="text-xl font-semibold tracking-[-0.01em] text-ink-900 sm:text-2xl">{title}</h1>
              <p className="mt-1 text-sm text-ink-500">
                {total.toLocaleString("en-IN")} {total === 1 ? "home" : "homes"} available
                {personalized && filters.sort === "recommended" && (
                  <span className="ml-2 font-medium text-brand-700">· Ranked for you</span>
                )}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Button variant="secondary" size="sm" onClick={saveSearch} disabled={!anyFilter} title={anyFilter ? "" : "Add a filter first"}>
                <BellPlus className="h-4 w-4" /> Save search
              </Button>
              <select
                value={filters.sort}
                onChange={(e) => apply({ sort: e.target.value as SortKey })}
                className="h-8 rounded-md border border-ink-300/80 bg-white px-2.5 text-[13px] font-medium text-ink-800 outline-none focus:border-brand-600"
                aria-label="Sort"
              >
                <option value="recommended">{personalized ? "Best match" : "Recommended"}</option>
                <option value="newest">Newest first</option>
                <option value="price_asc">Rent: low to high</option>
                <option value="price_desc">Rent: high to low</option>
                {filters.near && <option value="nearest">Nearest</option>}
              </select>
            </div>
          </div>

          {items.length === 0 ? (
            <div className="mt-8">
              <EmptyState
                icon={<SearchX className="h-6 w-6" />}
                title="No homes match these filters yet"
                body="Try a nearby area or a wider budget. Save this search and we'll tell you as soon as a matching home is posted."
                action={
                  <div className="flex gap-2">
                    <Button variant="secondary" onClick={saveSearch} disabled={!anyFilter}>
                      <BellPlus className="h-4 w-4" /> Save search
                    </Button>
                    <Link href="/search" className={buttonClass()}>
                      Clear filters
                    </Link>
                  </div>
                }
              />
            </div>
          ) : (
            <div className={cn("mt-6 grid gap-x-5 gap-y-9 sm:grid-cols-2", showMap ? "xl:grid-cols-2 2xl:grid-cols-3" : "lg:grid-cols-3 xl:grid-cols-4")}>
              {items.map(({ l, match }) => (
                <div key={l.id} onMouseEnter={() => setHovered(l.id)} onMouseLeave={() => setHovered(null)}>
                  <ListingCard l={l} match={match} saved={favs.has(l.id)} highlighted={hovered === l.id} />
                </div>
              ))}
            </div>
          )}

          {pages > 1 && (
            <nav className="mt-12 flex items-center justify-center gap-2" aria-label="Pagination">
              <Button variant="secondary" size="icon" disabled={filters.page <= 1} onClick={() => apply({ page: filters.page - 1 })} aria-label="Previous page">
                <ChevronLeft className="h-4 w-4" />
              </Button>
              {Array.from({ length: pages }, (_, i) => i + 1)
                .filter((p) => p === 1 || p === pages || Math.abs(p - filters.page) <= 1)
                .map((p, i, arr) => (
                  <span key={p} className="flex items-center gap-2">
                    {i > 0 && p - arr[i - 1] > 1 && <span className="text-ink-500">…</span>}
                    <button
                      onClick={() => apply({ page: p })}
                      className={cn("h-10 min-w-10 rounded-xl px-3 text-sm font-semibold", p === filters.page ? "bg-ink-900 text-white" : "text-ink-700 hover:bg-ink-100")}
                      aria-current={p === filters.page ? "page" : undefined}
                    >
                      {p}
                    </button>
                  </span>
                ))}
              <Button variant="secondary" size="icon" disabled={filters.page >= pages} onClick={() => apply({ page: filters.page + 1 })} aria-label="Next page">
                <ChevronRight className="h-4 w-4" />
              </Button>
            </nav>
          )}
        </div>

        {/* Map (desktop) */}
        {showMap && (
          <div className="hidden lg:block">
            <div className="sticky top-[125px] h-[calc(100dvh-125px)] border-l border-ink-200">
              <ListingsMap points={points} activeId={hovered} onHover={setHovered} onSelect={(id) => router.push(`/listings/${id}`)} />
            </div>
          </div>
        )}
      </div>

      {/* Map (mobile) */}
      <button
        onClick={() => setMobileMap(true)}
        className="fixed bottom-6 left-1/2 z-30 inline-flex -translate-x-1/2 items-center gap-2 rounded-full bg-ink-900 px-5 py-3 text-sm font-semibold text-white shadow-lift lg:hidden"
      >
        <MapIcon className="h-4 w-4" /> Map
      </button>
      {mobileMap && (
        <div className="fixed inset-0 z-50 bg-white lg:hidden">
          <ListingsMap points={points} onSelect={(id) => router.push(`/listings/${id}`)} />
          <button onClick={() => setMobileMap(false)} className="absolute left-1/2 top-4 z-[1000] inline-flex -translate-x-1/2 items-center gap-2 rounded-full bg-ink-900 px-5 py-3 text-sm font-semibold text-white shadow-lift">
            <List className="h-4 w-4" /> Show list
          </button>
        </div>
      )}

      {moreOpen && <MoreFilters filters={filters} onClose={() => setMoreOpen(false)} onApply={(p) => (apply(p), setMoreOpen(false))} />}
    </div>
  );
}

function PriceForm({ filters, onApply }: { filters: SearchFilters; onApply: (p: Partial<SearchFilters>) => void }) {
  const [min, setMin] = useState(filters.minRent?.toString() ?? "");
  const [max, setMax] = useState(filters.maxRent?.toString() ?? "");
  const presets = [10000, 20000, 30000, 50000, 80000];
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onApply({ minRent: min ? Number(min) : undefined, maxRent: max ? Number(max) : undefined });
      }}
    >
      <div className="text-sm font-semibold text-ink-900">Monthly rent (৳)</div>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <input className="input" inputMode="numeric" placeholder="Min" value={min} onChange={(e) => setMin(e.target.value.replace(/\D/g, ""))} />
        <input className="input" inputMode="numeric" placeholder="Max" value={max} onChange={(e) => setMax(e.target.value.replace(/\D/g, ""))} />
      </div>
      <div className="mt-3 flex flex-wrap gap-1.5">
        {presets.map((p) => (
          <button type="button" key={p} className="chip px-3 py-1.5 text-xs" data-active={max === String(p)} onClick={() => setMax(String(p))}>
            Under {formatBDT(p)}
          </button>
        ))}
      </div>
      <div className="mt-4 flex justify-between">
        <button type="button" className="text-sm font-semibold text-ink-600 hover:text-ink-900" onClick={() => onApply({ minRent: undefined, maxRent: undefined })}>
          Reset
        </button>
        <Button size="sm" type="submit">
          Apply
        </Button>
      </div>
    </form>
  );
}

function MoreFilters({ filters, onClose, onApply }: { filters: SearchFilters; onClose: () => void; onApply: (p: Partial<SearchFilters>) => void }) {
  const [f, setF] = useState({
    facilities: filters.facilities,
    furnished: filters.furnished,
    ownerOnly: filters.ownerOnly,
    pets: filters.pets,
    availableBy: filters.availableBy,
    baths: filters.baths,
  });
  const months = useMemo(() => {
    const out: { v: string; label: string }[] = [];
    const d = new Date();
    for (let i = 0; i < 6; i++) {
      const m = new Date(d.getFullYear(), d.getMonth() + i, 1);
      out.push({ v: `${m.getFullYear()}-${String(m.getMonth() + 1).padStart(2, "0")}`, label: m.toLocaleDateString("en-GB", { month: "short", year: "numeric" }) });
    }
    return out;
  }, []);
  const toggleFacility = (k: Facility) =>
    setF((s) => ({ ...s, facilities: s.facilities.includes(k) ? s.facilities.filter((x) => x !== k) : [...s.facilities, k] }));
  const setFlag = (k: "furnished" | "ownerOnly" | "pets", v: boolean) => setF((s) => ({ ...s, [k]: v || undefined }));

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center" role="dialog" aria-modal aria-label="More filters">
      <div className="absolute inset-0 bg-ink-950/40 backdrop-blur-sm" onClick={onClose} />
      <div className="relative flex max-h-[90dvh] w-full max-w-xl animate-fade-in flex-col rounded-t-3xl bg-white shadow-lift sm:rounded-xl">
        <div className="flex items-center justify-between border-b border-ink-100 px-6 py-4">
          <h2 className="text-lg font-semibold">More filters</h2>
          <button onClick={onClose} className="flex h-9 w-9 items-center justify-center rounded-full hover:bg-ink-100" aria-label="Close">
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="overflow-y-auto px-6 py-5">
          <h3 className="font-semibold text-ink-900">Must-have facilities</h3>
          <div className="mt-3 flex flex-wrap gap-2">
            {FACILITY_KEYS.map((k) => (
              <button key={k} className="chip" data-active={f.facilities.includes(k)} onClick={() => toggleFacility(k)}>
                {FACILITIES[k]}
              </button>
            ))}
          </div>

          <h3 className="mt-7 font-semibold text-ink-900">Bathrooms</h3>
          <div className="mt-3 flex gap-2">
            {[0, 1, 2, 3].map((b) => (
              <button key={b} className="chip flex-1 justify-center" data-active={(f.baths ?? 0) === b} onClick={() => setF((s) => ({ ...s, baths: b || undefined }))}>
                {b === 0 ? "Any" : `${b}+`}
              </button>
            ))}
          </div>

          <h3 className="mt-7 font-semibold text-ink-900">Move in by</h3>
          <div className="mt-3 flex flex-wrap gap-2">
            <button className="chip" data-active={!f.availableBy} onClick={() => setF((s) => ({ ...s, availableBy: undefined }))}>
              Any time
            </button>
            {months.map((m) => (
              <button key={m.v} className="chip" data-active={f.availableBy === m.v} onClick={() => setF((s) => ({ ...s, availableBy: m.v }))}>
                {m.label}
              </button>
            ))}
          </div>

          <div className="mt-6 divide-y divide-ink-100">
            <CheckRow label="Owners only" hint="Hide listings posted by agents or brokers" checked={!!f.ownerOnly} onChange={(v) => setFlag("ownerOnly", v)} />
            <CheckRow label="Furnished or semi-furnished" hint="Has some furniture included" checked={!!f.furnished} onChange={(v) => setFlag("furnished", v)} />
            <CheckRow label="Pets allowed" hint="Owner accepts cats or other pets" checked={!!f.pets} onChange={(v) => setFlag("pets", v)} />
          </div>
        </div>
        <div className="flex items-center justify-between border-t border-ink-100 px-6 py-4">
          <button
            className="text-sm font-semibold text-ink-600 underline-offset-4 hover:underline"
            onClick={() => setF({ facilities: [], furnished: undefined, ownerOnly: undefined, pets: undefined, availableBy: undefined, baths: undefined })}
          >
            Reset
          </button>
          <Button onClick={() => onApply(f)}>Show homes</Button>
        </div>
      </div>
    </div>
  );
}

function CheckRow({ label, hint, checked, onChange }: { label: string; hint: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-4 py-3">
      <span>
        <span className="block text-[15px] font-medium text-ink-900">{label}</span>
        <span className="block text-sm text-ink-500">{hint}</span>
      </span>
      <input type="checkbox" className="h-5 w-5 accent-brand-700" checked={checked} onChange={(e) => onChange(e.target.checked)} />
    </label>
  );
}
