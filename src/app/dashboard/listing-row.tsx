"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { AlertCircle, MoreHorizontal } from "lucide-react";
import { toast } from "sonner";
import { Button, StatusDot, cn } from "@/components/ui";
import { LISTING_STATUS, UNIT_TYPES, type ListingStatus } from "@/lib/constants";
import { daysUntil, formatBDT } from "@/lib/format";
import type { ListingDTO } from "@/lib/listings";

const TONE: Record<ListingStatus, "brand" | "amber" | "neutral" | "red" | "blue"> = {
  live: "brand",
  awaiting_owner: "amber",
  pending: "amber",
  paused: "neutral",
  rented: "blue",
  expired: "neutral",
  rejected: "red",
};

/** Set for a listing shown in the agent account: the owner's permission behind it. */
export type RowMandate = { id: string; status: string; confirmed: boolean; ownerName: string };

export function ListingRow({
  l,
  flagLabels,
  queue,
  tenancy,
  mandate,
}: {
  l: ListingDTO;
  flagLabels: string[];
  queue: number;
  tenancy: "active" | "notice" | null;
  /** `null` means an agent listing whose arrangement is over; leave out for the owner's own listings. */
  mandate?: RowMandate | null;
}) {
  const byAgent = mandate !== undefined;
  const base = byAgent ? "/agent" : "/dashboard";
  const allowed = !byAgent || mandate?.status === "active";
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [menu, setMenu] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!menu) return;
    const h = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setMenu(false);
    const k = (e: KeyboardEvent) => e.key === "Escape" && setMenu(false);
    document.addEventListener("mousedown", h);
    document.addEventListener("keydown", k);
    return () => {
      document.removeEventListener("mousedown", h);
      document.removeEventListener("keydown", k);
    };
  }, [menu]);

  const act = async (action: "pause" | "resume" | "rented" | "renew") => {
    setMenu(false);
    if (action === "rented" && !confirm("Mark this home as rented outside ToLet Dhaka? It leaves search, open viewings are cancelled and everyone who enquired is told.")) return;
    setBusy(true);
    const res = await fetch(`/api/listings/${l.id}/status`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action }),
    });
    const data = await res.json();
    setBusy(false);
    if (!res.ok) return toast.error(data.error);
    toast.success({ pause: "Listing paused", resume: "Listing is live again", rented: "Marked as rented", renew: "Listed for another 30 days" }[action]);
    router.refresh();
  };

  const remove = async () => {
    setMenu(false);
    if (!confirm("Delete this listing permanently? Conversations about it will also be deleted.")) return;
    const res = await fetch(`/api/listings/${l.id}`, { method: "DELETE" });
    if (!res.ok) return toast.error((await res.json()).error);
    toast.success("Listing deleted");
    router.refresh();
  };

  const days = l.expiresAt ? daysUntil(l.expiresAt) : null;
  const expiringSoon = l.status === "live" && days !== null && days <= 7;
  const canRelist = allowed && ["expired", "rented"].includes(l.status) && tenancy !== "active";

  const mandateAct = async (action: "resend" | "end") => {
    setMenu(false);
    if (action === "end" && !confirm(mandate?.confirmed ? "Stop managing this home? The listing goes back to the owner, and booked visits and unsigned drafts are cancelled." : "Withdraw your request to the owner? This listing will be closed.")) return;
    setBusy(true);
    const res = await fetch(`/api/mandates/${mandate!.id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action }) });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return toast.error(data.error);
    toast.success(action === "resend" ? "Request sent to the owner again" : "Done");
    router.refresh();
  };
  const statusText =
    l.status === "rented" && tenancy === "active" ? "Rented · tenancy active" : l.status === "rented" && tenancy === "notice" ? "Rented · tenant leaving" : LISTING_STATUS[l.status];

  return (
    <div className={cn("p-4 transition-opacity sm:p-5", busy && "opacity-60")}>
      <div className="flex gap-4">
        <Link href={`/listings/${l.id}`} className="h-20 w-28 shrink-0 overflow-hidden rounded-md bg-ink-100 sm:h-24 sm:w-32">
          {l.images[0] && <img src={l.images[0].replace("w=1400", "w=400")} alt="" className="h-full w-full object-cover" />}
        </Link>
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <StatusDot tone={TONE[l.status]}>{statusText}</StatusDot>
                <span className="text-[13px] text-ink-500">
                  {UNIT_TYPES[l.type]} · {l.areaName}
                </span>
              </div>
              <Link href={`/listings/${l.id}`} className="mt-1 line-clamp-1 font-medium text-ink-900 hover:underline">
                {l.title}
              </Link>
              <div className="num mt-0.5 text-[13px] text-ink-600">
                <span className="font-medium text-ink-900">{formatBDT(l.rent)}</span>/month
                {l.status === "live" && days !== null && (
                  <span className={cn("ml-2", expiringSoon ? "font-medium text-amber-700" : "text-ink-500")}>
                    · {days > 0 ? `listed for ${days} more ${days === 1 ? "day" : "days"}` : "expires today"}
                  </span>
                )}
              </div>
            </div>
            <div className="relative" ref={ref}>
              <button
                onClick={() => setMenu((m) => !m)}
                className="flex h-8 w-8 items-center justify-center rounded-md text-ink-500 hover:bg-ink-100 hover:text-ink-900"
                aria-label="Listing actions"
                aria-expanded={menu}
              >
                <MoreHorizontal className="h-[18px] w-[18px]" />
              </button>
              {menu && (
                <div className="absolute right-0 top-9 z-20 w-56 animate-fade-in overflow-hidden rounded-lg border border-ink-200 bg-white py-1 shadow-lift">
                  {(!byAgent || mandate) && <MenuItem onClick={() => router.push(`${base}/listings/${l.id}/edit`)}>Edit listing</MenuItem>}
                  {allowed && ["live", "paused", "rented", "expired"].includes(l.status) && <MenuItem onClick={() => router.push(`/agreements/new?listing=${l.id}`)}>Prepare an agreement</MenuItem>}
                  {l.status === "live" && <MenuItem onClick={() => act("pause")}>Pause</MenuItem>}
                  {allowed && l.status === "paused" && !l.held && <MenuItem onClick={() => act("resume")}>Resume</MenuItem>}
                  {canRelist && <MenuItem onClick={() => act("renew")}>Relist for 30 days</MenuItem>}
                  {["live", "paused", "expired"].includes(l.status) && <MenuItem onClick={() => act("rented")}>Mark as rented elsewhere</MenuItem>}
                  <div className="my-1 h-px bg-ink-100" />
                  {mandate?.status === "pending" && <MenuItem onClick={() => mandateAct("resend")}>Send the owner’s request again</MenuItem>}
                  {mandate && (
                    <MenuItem onClick={() => mandateAct("end")} danger>
                      {mandate.confirmed ? "Stop managing" : "Withdraw request"}
                    </MenuItem>
                  )}
                  {!mandate?.confirmed && (
                    <MenuItem onClick={remove} danger>
                      Delete
                    </MenuItem>
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-[13px] text-ink-500">
            <span className="num">{l.stats.views.toLocaleString("en-IN")} views</span>
            <span className="num">{l.stats.saves} saves</span>
            <span className="num">
              {l.stats.leads} {l.stats.leads === 1 ? "enquiry" : "enquiries"}
            </span>
            {queue > 0 && (
              <Link href="/viewings" className="num font-medium text-amber-700 hover:underline">
                {queue} {queue === 1 ? "person" : "people"} lined up to view
              </Link>
            )}
            <span className="ml-auto flex gap-2">
              {expiringSoon && (
                <Button size="sm" variant="secondary" onClick={() => act("renew")}>
                  Still available
                </Button>
              )}
              {canRelist && l.status === "rented" && (
                <Button size="sm" variant="secondary" onClick={() => act("renew")}>
                  Relist
                </Button>
              )}
            </span>
          </div>
        </div>
      </div>

      {l.status === "awaiting_owner" && (
        <div className="mt-4 flex gap-2.5 rounded-lg bg-amber-50 px-4 py-3 text-[13px] leading-relaxed text-amber-900">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            Waiting for {mandate?.ownerName || "the owner"} to confirm. It goes live only after that. If they did not get the message, send it again from the menu.
          </div>
        </div>
      )}

      {(l.status === "pending" || l.status === "rejected" || (l.status === "paused" && (flagLabels.length > 0 || l.held))) && (
        <div className={cn("mt-4 flex gap-2.5 rounded-lg px-4 py-3 text-[13px] leading-relaxed", l.status === "rejected" || (l.status === "paused" && l.held) ? "bg-red-50 text-red-800" : "bg-amber-50 text-amber-900")}>
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            {l.status === "pending" && "Our team is reviewing this listing, usually within 4 working hours. "}
            {l.status === "rejected" && l.hold === "mandate" && <>Closed: {l.moderationNote || "the owner did not allow this listing."} </>}
            {l.status === "rejected" && l.hold !== "mandate" && <>Not approved{l.moderationNote ? `: ${l.moderationNote}` : ""}. Edit the listing to resubmit it. </>}
            {l.status === "paused" && l.hold === "agent" && <>{l.moderationNote || "Paused because of your agent account"}. </>}
            {l.status === "paused" && l.held && l.hold !== "agent" && <>Paused by ToLet Dhaka{l.moderationNote ? `: ${l.moderationNote}` : ""}. Edit the listing to send it for review. </>}
            {l.status === "paused" && !l.held && "Paused after tenant reports. Resume it if the home is still available. "}
            {flagLabels.length > 0 && <span className="opacity-80">Checks flagged: {flagLabels.join(", ")}.</span>}
          </div>
        </div>
      )}
    </div>
  );
}

function MenuItem({ children, onClick, danger }: { children: React.ReactNode; onClick: () => void; danger?: boolean }) {
  return (
    <button onClick={onClick} className={cn("block w-full px-3.5 py-2 text-left text-sm transition-colors", danger ? "text-red-600 hover:bg-red-50" : "text-ink-700 hover:bg-ink-50 hover:text-ink-900")}>
      {children}
    </button>
  );
}
