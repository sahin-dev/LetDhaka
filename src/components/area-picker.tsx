"use client";

import { Check, X } from "lucide-react";
import { useState } from "react";
import { AREAS, getArea, searchAreas } from "@/lib/areas";
import { cn } from "./ui";

/** Chooses several areas, with search in English or Bangla. */
export function AreaPicker({ value, onChange, max, exclude = [] }: { value: string[]; onChange: (v: string[]) => void; max: number; exclude?: string[] }) {
  const [q, setQ] = useState("");
  const options = (q.trim() ? searchAreas(q, AREAS.length) : AREAS).filter((a) => !exclude.includes(a.slug) && !value.includes(a.slug));
  const full = value.length >= max;

  return (
    <div>
      {value.length > 0 && (
        <div className="mb-3 flex flex-wrap gap-2">
          {value.map((slug) => (
            <button key={slug} type="button" className="chip" data-active="true" onClick={() => onChange(value.filter((x) => x !== slug))} aria-label={`Remove ${getArea(slug)?.name}`}>
              <Check className="h-3.5 w-3.5" /> {getArea(slug)?.name ?? slug} <X className="h-3.5 w-3.5" />
            </button>
          ))}
        </div>
      )}
      <input className="input" placeholder="Search areas, e.g. Mirpur or ধানমন্ডি" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search areas" />
      <div className="mt-2 flex max-h-40 flex-wrap gap-2 overflow-y-auto">
        {options.map((a) => (
          <button key={a.slug} type="button" disabled={full} className={cn("chip", full && "cursor-not-allowed opacity-50")} onClick={() => onChange([...value, a.slug])}>
            {a.name}
          </button>
        ))}
        {!options.length && <span className="text-sm text-ink-500">No other area matches.</span>}
      </div>
      <p className="mt-2 text-xs text-ink-500">
        {value.length} of {max} chosen
      </p>
    </div>
  );
}
