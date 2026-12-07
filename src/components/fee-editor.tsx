"use client";

import { FEE_PAYERS, feeProblem, feeShares, type AgentFee, type FeePayer } from "@/lib/fees";
import { formatBDT } from "@/lib/format";
import { cn } from "./ui";

/** Sets an agent's charge. With a rent given, it shows exactly what each side would pay. */
export function FeeEditor({ value, onChange, maxPercent, rent = 0 }: { value: AgentFee; onChange: (v: AgentFee) => void; maxPercent: number; rent?: number }) {
  const set = (patch: Partial<AgentFee>) => onChange({ ...value, ...patch });
  const problem = feeProblem(value, rent, maxPercent);
  const shares = feeShares(value, rent, maxPercent);
  const chip = (active: boolean) => cn("chip", active && "!border-ink-900");

  return (
    <div className="space-y-4">
      <div>
        <span className="label">Charge per settlement</span>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={chip(value.type === "percent")} data-active={value.type === "percent"} onClick={() => set({ type: "percent", value: Math.min(50, maxPercent) })}>
            Percent of one month’s rent
          </button>
          <button type="button" className={chip(value.type === "fixed")} data-active={value.type === "fixed"} onClick={() => set({ type: "fixed", value: rent ? Math.round(rent / 2) : 10_000 })}>
            Fixed amount
          </button>
        </div>
      </div>
      <label className="block max-w-xs">
        <span className="label">{value.type === "percent" ? "Percent" : "Amount (৳)"}</span>
        <input
          className="input num"
          inputMode="numeric"
          value={value.value ? String(value.value) : ""}
          placeholder="0"
          onChange={(e) => set({ value: Number(e.target.value.replace(/\D/g, "").slice(0, 7)) })}
        />
        {value.type === "percent" && <span className="mt-1 block text-xs text-ink-500">Up to {maxPercent}% of one month’s rent.</span>}
      </label>
      <div>
        <span className="label">Who pays</span>
        <div className="flex flex-wrap gap-2">
          {(Object.keys(FEE_PAYERS) as FeePayer[]).map((k) => (
            <button key={k} type="button" className={chip(value.payer === k)} data-active={value.payer === k} onClick={() => set({ payer: k })}>
              {FEE_PAYERS[k]}
            </button>
          ))}
        </div>
      </div>
      {value.payer === "split" && (
        <label className="block max-w-xs">
          <span className="label">Tenant’s share (%)</span>
          <input className="input num" inputMode="numeric" value={value.tenantPortion || ""} onChange={(e) => set({ tenantPortion: Number(e.target.value.replace(/\D/g, "").slice(0, 2)) })} />
        </label>
      )}
      {problem ? (
        <p role="alert" className="text-sm text-red-700">{problem}</p>
      ) : rent > 0 ? (
        <p className="num rounded-lg bg-ink-50 px-3.5 py-2.5 text-[13px] text-ink-700">
          At {formatBDT(rent)} rent the charge is <b>{formatBDT(shares.amount)}</b>: tenant {formatBDT(shares.tenant)}, owner {formatBDT(shares.owner)}.
        </p>
      ) : null}
    </div>
  );
}
