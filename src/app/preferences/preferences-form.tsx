"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Briefcase, Check, X } from "lucide-react";
import { toast } from "sonner";
import { AreaCombobox } from "@/components/area-combobox";
import { Button } from "@/components/ui";
import { getArea } from "@/lib/areas";
import { ELIGIBILITY, ELIGIBILITY_KEYS, FACILITIES, UNIT_TYPES, type Eligibility, type Facility, type UnitType } from "@/lib/constants";

type Prefs = {
  householdType: string | null;
  budgetMin: number | null;
  budgetMax: number | null;
  areas: string[];
  workArea: string | null;
  unitTypes: string[];
  bedrooms: number | null;
  mustHaves: string[];
  moveIn: string | null;
};

const MUST_HAVES: Facility[] = ["lift", "gas_line", "generator", "car_parking", "security_guard", "cctv", "wasa_water", "ips"];
const TYPES: UnitType[] = ["family_flat", "bachelor_flat", "sublet", "seat", "hostel", "office", "shop"];
const BUDGETS = [8000, 15000, 25000, 40000, 60000, 100000];

export function PreferencesForm({ initial, welcome }: { initial: Prefs; welcome: boolean }) {
  const router = useRouter();
  const [p, setP] = useState<Prefs>(initial);
  const [busy, setBusy] = useState(false);
  const [pickerKey, setPickerKey] = useState(0);

  const toggle = <K extends "areas" | "unitTypes" | "mustHaves">(k: K, v: string) =>
    setP((s) => ({ ...s, [k]: s[k].includes(v) ? s[k].filter((x) => x !== v) : [...s[k], v] }));

  const save = async () => {
    setBusy(true);
    const res = await fetch("/api/me", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ preferences: p }),
    });
    setBusy(false);
    if (!res.ok) return toast.error((await res.json()).error);
    toast.success("Preferences saved");
    router.push("/for-you");
    router.refresh();
  };

  return (
    <div>
      <div className="flex items-start gap-4">
        <div>
          <h1 className="text-[28px] font-semibold tracking-[-0.02em] sm:text-[32px]">{welcome ? "Let's find homes that fit you" : "Home preferences"}</h1>
          <p className="mt-1.5 text-[15px] text-ink-500">Takes under a minute. We use this to rank listings for you and explain why each one fits. Every question is optional.</p>
        </div>
      </div>

      <div className="mt-8 space-y-5">
        <Card n={1} title="Who is moving?">
          <div className="flex flex-wrap gap-2">
            {ELIGIBILITY_KEYS.map((k) => (
              <button key={k} className="chip" data-active={p.householdType === k} onClick={() => setP({ ...p, householdType: p.householdType === k ? null : k })}>
                {ELIGIBILITY[k as Eligibility]}
              </button>
            ))}
          </div>
        </Card>

        <Card n={2} title="Monthly budget, including service charge">
          <div className="flex flex-wrap gap-2">
            {BUDGETS.map((b) => (
              <button key={b} className="chip" data-active={p.budgetMax === b} onClick={() => setP({ ...p, budgetMax: p.budgetMax === b ? null : b })}>
                Up to ৳{b.toLocaleString("en-IN")}
              </button>
            ))}
          </div>
          <div className="mt-4 grid max-w-sm grid-cols-2 gap-3">
            <div>
              <label className="label" htmlFor="bmin">Min (৳)</label>
              <input id="bmin" className="input" inputMode="numeric" value={p.budgetMin ?? ""} onChange={(e) => setP({ ...p, budgetMin: e.target.value ? Number(e.target.value.replace(/\D/g, "")) : null })} />
            </div>
            <div>
              <label className="label" htmlFor="bmax">Max (৳)</label>
              <input id="bmax" className="input" inputMode="numeric" value={p.budgetMax ?? ""} onChange={(e) => setP({ ...p, budgetMax: e.target.value ? Number(e.target.value.replace(/\D/g, "")) : null })} />
            </div>
          </div>
        </Card>

        <Card n={3} title="Where do you want to live?" hint="Pick up to 8 areas">
          <AreaCombobox
            key={pickerKey}
            value={null}
            onChange={(slug) => {
              if (slug && !p.areas.includes(slug) && p.areas.length < 8) setP((s) => ({ ...s, areas: [...s.areas, slug] }));
              setPickerKey((k) => k + 1);
            }}
            placeholder="Add an area"
          />
          {p.areas.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-2">
              {p.areas.map((a) => (
                <span key={a} className="inline-flex items-center gap-1.5 rounded-full bg-brand-50 py-1.5 pl-3.5 pr-1.5 text-sm font-medium text-brand-800 ring-1 ring-brand-200">
                  {getArea(a)?.name}
                  <button onClick={() => toggle("areas", a)} className="flex h-6 w-6 items-center justify-center rounded-full hover:bg-brand-100" aria-label={`Remove ${getArea(a)?.name}`}>
                    <X className="h-3.5 w-3.5" />
                  </button>
                </span>
              ))}
            </div>
          )}
        </Card>

        <Card n={4} title="Where do you work or study?" hint="We'll estimate your commute for each home">
          <div className="flex items-center gap-3">
            <Briefcase className="h-5 w-5 shrink-0 text-ink-500" />
            <AreaCombobox value={p.workArea} onChange={(workArea) => setP({ ...p, workArea })} placeholder="Office or campus area, e.g. Gulshan" className="flex-1" />
          </div>
        </Card>

        <Card n={5} title="What kind of home?">
          <div className="flex flex-wrap gap-2">
            {TYPES.map((t) => (
              <button key={t} className="chip" data-active={p.unitTypes.includes(t)} onClick={() => toggle("unitTypes", t)}>
                {UNIT_TYPES[t]}
              </button>
            ))}
          </div>
          <div className="mt-4 flex items-center gap-2">
            <span className="mr-2 text-sm font-medium text-ink-700">Bedrooms</span>
            {[null, 1, 2, 3, 4].map((b) => (
              <button key={String(b)} className="chip min-w-12 justify-center" data-active={p.bedrooms === b} onClick={() => setP({ ...p, bedrooms: b })}>
                {b === null ? "Any" : `${b}+`}
              </button>
            ))}
          </div>
        </Card>

        <Card n={6} title="Must-haves">
          <div className="flex flex-wrap gap-2">
            {MUST_HAVES.map((f) => (
              <button key={f} className="chip" data-active={p.mustHaves.includes(f)} onClick={() => toggle("mustHaves", f)}>
                {p.mustHaves.includes(f) && <Check className="h-3.5 w-3.5" />}
                {FACILITIES[f]}
              </button>
            ))}
          </div>
          <div className="mt-4 max-w-xs">
            <label className="label" htmlFor="movein">Planning to move in</label>
            <input id="movein" type="month" className="input" value={p.moveIn ?? ""} onChange={(e) => setP({ ...p, moveIn: e.target.value || null })} />
          </div>
        </Card>
      </div>

      <div className="sticky bottom-0 mt-8 flex items-center justify-end gap-3 border-t border-ink-200 bg-ink-50/90 py-4 backdrop-blur">
        <Button variant="ghost" onClick={() => router.push("/search")}>
          Skip for now
        </Button>
        <Button size="lg" onClick={save} disabled={busy}>
          {busy ? "Saving…" : "Show my matches"}
        </Button>
      </div>
    </div>
  );
}

function Card({ n, title, hint, children }: { n: number; title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="card p-6">
      <div className="mb-4 flex items-baseline gap-3">
        <span className="text-sm font-semibold text-ink-300">0{n}</span>
        <div>
          <h2 className="font-semibold text-ink-900">{title}</h2>
          {hint && <p className="text-sm text-ink-500">{hint}</p>}
        </div>
      </div>
      {children}
    </section>
  );
}
