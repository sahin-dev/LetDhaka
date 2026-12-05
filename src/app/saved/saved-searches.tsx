"use client";

import Link from "next/link";
import { useState } from "react";
import { BellRing, ChevronRight, Trash2 } from "lucide-react";
import { toast } from "sonner";

type S = { id: string; label: string; query: string };

export function SavedSearches({ initial }: { initial: S[] }) {
  const [items, setItems] = useState(initial);
  const remove = async (id: string) => {
    setItems((xs) => xs.filter((x) => x.id !== id));
    const res = await fetch(`/api/saved-searches/${id}`, { method: "DELETE" });
    if (!res.ok) {
      toast.error("Could not delete the search.");
      setItems(initial);
    } else toast.success("Alert removed");
  };
  if (!items.length) {
    return (
      <p className="rounded-2xl border border-dashed border-ink-300 px-5 py-6 text-[15px] text-ink-500">
        No saved searches yet. Use <span className="font-semibold text-ink-700">Save search</span> on the search page to get alerts when new homes match.
      </p>
    );
  }
  return (
    <ul className="card divide-y divide-ink-100">
      {items.map((s) => (
        <li key={s.id} className="flex items-center gap-4 px-5 py-4">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700">
            <BellRing className="h-5 w-5" />
          </span>
          <Link href={`/search?${s.query}`} className="group min-w-0 flex-1">
            <span className="block truncate font-medium text-ink-900 group-hover:text-brand-800">{s.label}</span>
            <span className="block text-sm text-ink-500">Alerts on · in-app notifications</span>
          </Link>
          <Link href={`/search?${s.query}`} className="hidden h-9 items-center gap-1 rounded-lg px-3 text-sm font-semibold text-ink-700 hover:bg-ink-100 sm:inline-flex">
            View <ChevronRight className="h-4 w-4" />
          </Link>
          <button onClick={() => remove(s.id)} className="flex h-9 w-9 items-center justify-center rounded-lg text-ink-500 hover:bg-red-50 hover:text-red-600" aria-label={`Delete ${s.label}`}>
            <Trash2 className="h-4 w-4" />
          </button>
        </li>
      ))}
    </ul>
  );
}
