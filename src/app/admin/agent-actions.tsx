"use client";

import { useState } from "react";
import { ActionButton } from "@/components/action-button";
import { AreaPicker } from "@/components/area-picker";
import { getArea } from "@/lib/areas";

const NOTE = { field: "note", label: "Reason", required: true, placeholder: "Shown to the person, and kept in the activity log" };

/** Approve all or some of the areas applied for, ask for more, or refuse. */
export function ApplicationDecision({ id, name, areas, verified }: { id: string; name: string; areas: string[]; verified: boolean }) {
  const [chosen, setChosen] = useState(areas);
  const url = `/api/admin/agent-applications/${id}`;
  return (
    <div className="mt-4 border-t border-ink-100 pt-4">
      <fieldset>
        <legend className="label">Areas to approve</legend>
        <div className="flex flex-wrap gap-x-4 gap-y-2">
          {areas.map((slug) => (
            <label key={slug} className="flex items-center gap-2 text-sm text-ink-800">
              <input type="checkbox" className="accent-brand-700" checked={chosen.includes(slug)} onChange={(e) => setChosen(e.target.checked ? [...chosen, slug] : chosen.filter((x) => x !== slug))} />
              {getArea(slug)?.name ?? slug}
            </label>
          ))}
        </div>
      </fieldset>
      {!verified && <p className="mt-3 text-[13px] text-amber-800">Verify the applicant’s National ID before approving.</p>}
      <div className="mt-4 flex flex-wrap gap-2">
        <ActionButton
          url={url}
          body={{ action: "approve", areas: chosen }}
          variant="primary"
          disabled={!verified || !chosen.length}
          done="Approved. The applicant has been told."
          confirm={{ title: `Approve ${name}`, text: `They get an agent account and can list homes in ${chosen.length} area${chosen.length === 1 ? "" : "s"}. Each home still needs its owner’s confirmation.`, action: "Approve" }}
          note={{ field: "note", label: "Note (optional)" }}
        >
          Approve
        </ActionButton>
        <ActionButton url={url} body={{ action: "info" }} done="Sent back for more information" confirm={{ title: "Ask for more", text: "The applicant can edit the application and send it again.", action: "Send" }} note={{ ...NOTE, label: "What should they add?" }}>
          Ask for more
        </ActionButton>
        <ActionButton url={url} body={{ action: "reject" }} variant="ghost" done="Application rejected" confirm={{ title: "Reject application", text: "The applicant is told why and has to wait before applying again.", action: "Reject" }} note={NOTE}>
          Reject
        </ActionButton>
      </div>
    </div>
  );
}

export function AgentControls({ userId, name, status, areas, requested }: { userId: string; name: string; status: string; areas: string[]; requested: string[] }) {
  const [next, setNext] = useState(areas);
  const url = `/api/admin/agents/${userId}`;
  const changed = next.length !== areas.length || next.some((a) => !areas.includes(a));
  if (status === "revoked") return null;
  return (
    <div className="mt-4 space-y-3 border-t border-ink-100 pt-4">
      {requested.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg bg-amber-50 px-3 py-2 text-[13px] text-amber-950">
          <span className="mr-auto">Asks to add: {requested.map((a) => getArea(a)?.name ?? a).join(", ")}</span>
          <ActionButton url={url} body={{ action: "areas", areas: [...areas, ...requested] }} variant="primary" done="Areas added">
            Grant
          </ActionButton>
          <ActionButton url={url} body={{ action: "areas", areas }} done="Request declined" confirm={{ title: "Decline the area request", text: "Their areas stay as they are.", action: "Decline" }} note={{ ...NOTE, required: false, label: "Note (optional)" }}>
            Decline
          </ActionButton>
        </div>
      )}
      <details>
        <summary className="cursor-pointer text-[13px] font-medium text-ink-700 hover:text-ink-900">Change areas</summary>
        <div className="mt-3 max-w-xl">
          <AreaPicker value={next} onChange={setNext} max={40} />
          <div className="mt-3">
            <ActionButton
              url={url}
              body={{ action: "areas", areas: next }}
              variant="dark"
              disabled={!changed}
              done="Areas updated"
              confirm={{ title: `Change areas for ${name}`, text: "Live listings outside the new areas are paused and their upcoming viewings cancelled.", action: "Save areas" }}
              note={{ field: "note", label: "Note to the agent (optional)" }}
            >
              Save areas
            </ActionButton>
          </div>
        </div>
      </details>
      <div className="flex flex-wrap gap-2">
        {status === "active" && (
          <ActionButton
            url={url}
            body={{ action: "suspend" }}
            done="Agent suspended"
            confirm={{ title: `Suspend ${name}`, text: "Their agent listings are paused, upcoming viewings and unsigned agreements are cancelled, and owners are told. Their tenant and owner accounts keep working.", action: "Suspend" }}
            note={NOTE}
          >
            Suspend agent
          </ActionButton>
        )}
        {status === "suspended" && (
          <ActionButton url={url} body={{ action: "reinstate" }} variant="primary" done="Agent restored" confirm={{ title: `Restore ${name}`, text: "They get the agent account back. Paused listings stay paused until they resume them.", action: "Restore" }} note={{ field: "note", label: "Note (optional)" }}>
            Restore agent
          </ActionButton>
        )}
        <ActionButton
          url={url}
          body={{ action: "revoke" }}
          variant="ghost"
          done="Approval withdrawn"
          confirm={{ title: `Withdraw approval from ${name}`, text: "This ends every owner arrangement they hold and returns those homes to the owners, paused. It cannot be undone; they would have to apply again.", action: "Withdraw approval" }}
          note={NOTE}
        >
          Withdraw approval
        </ActionButton>
      </div>
    </div>
  );
}

/** Decisions on a disputed or wrongly raised charge. */
export function ChargeDecision({ id, number, disputed, shares, paid }: { id: string; number: string; disputed: boolean; shares: { tenant: number; owner: number }; paid: { tenant: number; owner: number } }) {
  const [tenant, setTenant] = useState(String(shares.tenant));
  const [owner, setOwner] = useState(String(shares.owner));
  const url = `/api/admin/settlements/${id}`;
  const decision = { ...NOTE, placeholder: "Everyone on the charge sees this" };
  const voidButton = (
    <ActionButton url={url} body={{ action: "void" }} variant="ghost" done="Charge voided" confirm={{ title: `Void charge ${number}`, text: "For a charge that should not exist. Nothing more can be collected on it. Money already paid is not returned through ToLet Dhaka.", action: "Void" }} note={decision}>
      Void
    </ActionButton>
  );
  if (!disputed) return <div className="mt-4 flex gap-2 border-t border-ink-100 pt-4">{voidButton}</div>;

  const field = (label: string, value: string, set: (v: string) => void, min: number, max: number) => (
    <label className="block w-40">
      <span className="label">{label}</span>
      <input className="input num" inputMode="numeric" value={value} onChange={(e) => set(e.target.value.replace(/\D/g, ""))} />
      <span className="mt-1 block text-xs text-ink-500">
        {min} to {max}
      </span>
    </label>
  );
  return (
    <div className="mt-4 space-y-3 border-t border-ink-100 pt-4">
      <div className="flex flex-wrap gap-2">
        <ActionButton url={url} body={{ action: "uphold" }} variant="primary" done="Charge upheld" confirm={{ title: `Uphold charge ${number}`, text: "The charge stands as the signed agreement states.", action: "Uphold" }} note={decision}>
          Uphold
        </ActionButton>
        <ActionButton url={url} body={{ action: "waive" }} done="Remaining charge waived" confirm={{ title: `Waive charge ${number}`, text: "Nothing more is owed. Money already paid stays recorded.", action: "Waive" }} note={decision}>
          Waive the rest
        </ActionButton>
        {voidButton}
      </div>
      <details>
        <summary className="cursor-pointer text-[13px] font-medium text-ink-700 hover:text-ink-900">Lower the charge</summary>
        <div className="mt-3 flex flex-wrap items-start gap-3">
          {field("Tenant’s share (৳)", tenant, setTenant, paid.tenant, shares.tenant)}
          {field("Owner’s share (৳)", owner, setOwner, paid.owner, shares.owner)}
          <div className="pt-6">
            <ActionButton url={url} body={{ action: "adjust", tenant: Number(tenant), owner: Number(owner) }} variant="dark" disabled={tenant === "" || owner === ""} done="Charge lowered" confirm={{ title: `Change charge ${number}`, text: `Tenant ৳${tenant}, owner ৳${owner}.`, action: "Save" }} note={decision}>
              Save new shares
            </ActionButton>
          </div>
        </div>
      </details>
    </div>
  );
}
