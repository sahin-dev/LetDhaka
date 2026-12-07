"use client";

import { LocateFixed, Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { AreaCombobox } from "./area-combobox";
import { cn } from "./ui";

const TABS = [
  { key: "", label: "All" },
  { key: "family_flat", label: "Family" },
  { key: "bachelor_flat", label: "Bachelor" },
  { key: "sublet", label: "Sublet" },
  { key: "seat", label: "Seat / Mess" },
  { key: "office", label: "Commercial" },
];

const BUDGETS = [
  { v: "", label: "Any budget" },
  { v: "10000", label: "Up to ৳10,000" },
  { v: "20000", label: "Up to ৳20,000" },
  { v: "30000", label: "Up to ৳30,000" },
  { v: "50000", label: "Up to ৳50,000" },
  { v: "80000", label: "Up to ৳80,000" },
];

export function HeroSearch() {
  const router = useRouter();
  const [type, setType] = useState("");
  const [area, setArea] = useState<string | null>(null);
  const [budget, setBudget] = useState("");

  const go = (extra?: Record<string, string>) => {
    const p = new URLSearchParams();
    if (type) p.set("type", type);
    if (area) p.set("area", area);
    if (budget) p.set("maxRent", budget);
    for (const [k, v] of Object.entries(extra ?? {})) p.set(k, v);
    router.push(`/search?${p.toString()}`);
  };

  const nearMe = () => {
    if (!navigator.geolocation) return toast.error("Location is not available on this device.");
    navigator.geolocation.getCurrentPosition(
      (pos) => go({ lat: pos.coords.latitude.toFixed(5), lng: pos.coords.longitude.toFixed(5), km: "3" }),
      () => toast.error("Allow location access to search near you."),
      { timeout: 8000 },
    );
  };

  return (
    <div className="w-full max-w-3xl">
      <div className="no-scrollbar mb-3 flex gap-5 overflow-x-auto border-b border-ink-200" role="tablist" aria-label="Type of home">
        {TABS.map((t) => (
          <button
            key={t.key}
            role="tab"
            aria-selected={type === t.key}
            onClick={() => setType(t.key)}
            className={cn(
              "-mb-px shrink-0 border-b-2 pb-2.5 text-sm transition-colors",
              type === t.key ? "border-ink-900 font-medium text-ink-900" : "border-transparent text-ink-500 hover:text-ink-900",
            )}
          >
            {t.label}
          </button>
        ))}
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          go();
        }}
        className="flex flex-col gap-1 rounded-xl border border-ink-300 bg-white p-1.5 shadow-card sm:flex-row sm:items-center sm:gap-0"
      >
        <AreaCombobox value={area} onChange={setArea} bare className="min-w-0 flex-1" placeholder="Area, e.g. Mirpur 10" />
        <div className="hidden h-8 w-px bg-ink-200 sm:block" />
        <select
          value={budget}
          onChange={(e) => setBudget(e.target.value)}
          className="h-12 rounded-lg bg-transparent px-3 text-[15px] text-ink-800 outline-none sm:w-40"
          aria-label="Budget"
        >
          {BUDGETS.map((b) => (
            <option key={b.v} value={b.v}>
              {b.label}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={nearMe}
          className="flex h-12 items-center justify-center gap-2 rounded-lg px-3 text-sm font-medium text-ink-600 transition hover:bg-ink-100 hover:text-ink-900"
          title="Search near me"
        >
          <LocateFixed className="h-4 w-4" /> <span className="sm:sr-only">Near me</span>
        </button>
        <button type="submit" className="flex h-12 items-center justify-center gap-2 rounded-lg bg-ink-900 px-6 text-[15px] font-medium text-white transition hover:bg-ink-800">
          <Search className="h-4 w-4" /> Search
        </button>
      </form>
    </div>
  );
}
