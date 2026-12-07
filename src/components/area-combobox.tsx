"use client";

import { MapPin, X } from "lucide-react";
import { useId, useMemo, useRef, useState } from "react";
import { getArea, searchAreas } from "@/lib/areas";
import { cn } from "./ui";

/** Area picker that matches English, Bangla and common phonetic spellings. */
export function AreaCombobox({
  value,
  onChange,
  placeholder = "Area, e.g. Mirpur 10 or ধানমন্ডি",
  className,
  inputClassName,
  bare = false,
  allowed,
}: {
  value: string | null;
  onChange: (slug: string | null) => void;
  placeholder?: string;
  className?: string;
  inputClassName?: string;
  bare?: boolean;
  /** Limits the choice to these areas, e.g. the ones an agent is approved for. */
  allowed?: string[];
}) {
  const selected = getArea(value);
  const [text, setText] = useState(selected?.name ?? "");
  const [open, setOpen] = useState(false);
  const [cursor, setCursor] = useState(0);
  const listId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const results = useMemo(() => {
    const q = selected && text === selected.name ? "" : text;
    return allowed ? searchAreas(q, 500).filter((a) => allowed.includes(a.slug)).slice(0, 8) : searchAreas(q, 8);
  }, [text, selected, allowed]);

  const choose = (slug: string | null) => {
    onChange(slug);
    setText(getArea(slug)?.name ?? "");
    setOpen(false);
  };

  return (
    <div className={cn("relative", className)}>
      <MapPin className="pointer-events-none absolute left-3.5 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-ink-500" />
      <input
        ref={inputRef}
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        className={cn(bare ? "h-12 w-full bg-transparent pl-10 pr-9 text-[15px] outline-none placeholder:text-ink-400" : "input pl-10 pr-9", inputClassName)}
        placeholder={placeholder}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setOpen(true);
          setCursor(0);
          if (!e.target.value) onChange(null);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 120)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setOpen(true);
            setCursor((c) => Math.min(results.length - 1, c + 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setCursor((c) => Math.max(0, c - 1));
          } else if (e.key === "Enter" && open && results[cursor]) {
            e.preventDefault();
            choose(results[cursor].slug);
          } else if (e.key === "Escape") setOpen(false);
        }}
      />
      {text && (
        <button
          type="button"
          className="absolute right-2.5 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full text-ink-500 hover:bg-ink-100 hover:text-ink-700"
          onClick={() => {
            choose(null);
            inputRef.current?.focus();
          }}
          aria-label="Clear area"
        >
          <X className="h-4 w-4" />
        </button>
      )}
      {open && results.length > 0 && (
        <ul id={listId} role="listbox" className="absolute left-0 right-0 top-full z-30 mt-2 max-h-80 animate-fade-in overflow-auto rounded-2xl border border-ink-200 bg-white p-1.5 shadow-lift">
          {results.map((a, i) => (
            <li
              key={a.slug}
              role="option"
              aria-selected={i === cursor}
              onMouseDown={(e) => {
                e.preventDefault();
                choose(a.slug);
              }}
              onMouseEnter={() => setCursor(i)}
              className={cn("flex cursor-pointer items-center gap-3 rounded-xl px-3 py-2.5", i === cursor && "bg-ink-50")}
            >
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-ink-100 text-ink-500">
                <MapPin className="h-4 w-4" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium text-ink-900">{a.name}</span>
                <span className="block font-bangla text-xs text-ink-500">
                  {a.nameBn} · Dhaka {a.zone}
                </span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
