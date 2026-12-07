"use client";

import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { Ban, Check, Eye, Gavel, Pause, RotateCcw, ShieldCheck, ShieldOff, X } from "lucide-react";
import { toast } from "sonner";
import { Modal } from "@/components/modal";
import { Button } from "@/components/ui";

/** Posts an admin decision, reports the outcome and refreshes the page (and the queue counts). */
function useAdminPost() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const post = async (url: string, body: object, success: string) => {
    setBusy(true);
    try {
      const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error ?? "Something went wrong. Please try again.");
        if (res.status === 409) router.refresh();
        return false;
      }
      toast.success(success);
      router.refresh();
      return true;
    } catch {
      toast.error("Network error. Check your connection and try again.");
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { post, busy };
}

type DialogSpec = {
  title: string;
  description: ReactNode;
  confirm: string;
  danger?: boolean;
  presets?: string[];
  placeholder?: string;
  /** 0 makes the note optional. */
  minLength?: number;
  initial?: string;
  run: (note: string) => Promise<boolean>;
};

/** Confirmation with a recorded reason. Every decision that affects someone goes through it. */
function ReasonDialog({ spec, onClose, busy }: { spec: DialogSpec; onClose: () => void; busy: boolean }) {
  const [note, setNote] = useState(spec.initial ?? "");
  const min = spec.minLength ?? 3;
  const ok = note.trim().length >= min;
  return (
    <Modal title={spec.title} onClose={onClose}>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (ok && (await spec.run(note.trim()))) onClose();
        }}
      >
        <div className="text-sm leading-relaxed text-ink-600">{spec.description}</div>
        {spec.presets && (
          <div className="mt-4 flex flex-wrap gap-1.5">
            {spec.presets.map((r) => (
              <button key={r} type="button" className="chip px-2.5 py-1 text-xs" data-active={note === r} onClick={() => setNote(r)}>
                {r}
              </button>
            ))}
          </div>
        )}
        <label className="mt-4 block">
          <span className="label">{min ? "Reason" : "Note (optional)"}</span>
          <textarea className="input" rows={3} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder={spec.placeholder} autoFocus />
        </label>
        <div className="mt-5 flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant={spec.danger ? "danger" : "primary"} disabled={!ok || busy}>
            {busy ? "Saving…" : spec.confirm}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function useDialog() {
  const [spec, setSpec] = useState<DialogSpec | null>(null);
  return { open: setSpec, render: (busy: boolean) => (spec ? <ReasonDialog spec={spec} busy={busy} onClose={() => setSpec(null)} /> : null) };
}

const LISTING_REASONS = ["Photos are not of this property", "Price looks wrong", "Asks for payment before a visit", "Discriminatory wording", "Duplicate of another listing", "Already rented"];

/* ---------------- Review queue ---------------- */

export function ReviewActions({ listingId, title }: { listingId: string; title: string }) {
  const { post, busy } = useAdminPost();
  const dialog = useDialog();
  const url = `/api/admin/listings/${listingId}`;
  return (
    <div className="flex shrink-0 gap-2 lg:flex-col">
      <Button size="sm" disabled={busy} onClick={() => post(url, { action: "approve" }, "Approved. The listing is live.")}>
        <Check className="h-4 w-4" /> Approve
      </Button>
      <Button
        size="sm"
        variant="danger"
        disabled={busy}
        onClick={() =>
          dialog.open({
            title: "Reject listing",
            description: (
              <>
                <strong className="text-ink-900">{title}</strong> goes back to the owner with your reason. When they edit it, it returns to this queue.
              </>
            ),
            confirm: "Reject listing",
            danger: true,
            presets: LISTING_REASONS,
            placeholder: "Shown to the owner",
            run: (note) => post(url, { action: "reject", note }, "Rejected. The owner has been told why."),
          })
        }
      >
        <X className="h-4 w-4" /> Reject
      </Button>
      {dialog.render(busy)}
    </div>
  );
}

/* ---------------- Reports ---------------- */

export function ReportActions({ listingId, exists, count }: { listingId: string; exists: boolean; count: number }) {
  const { post, busy } = useAdminPost();
  const dialog = useDialog();
  const url = `/api/admin/listings/${listingId}/reports`;
  const reports = `${count} report${count === 1 ? "" : "s"}`;
  return (
    <div className="flex shrink-0 flex-wrap gap-2 lg:flex-col">
      <Button
        size="sm"
        variant="secondary"
        disabled={busy}
        onClick={() =>
          dialog.open({
            title: `Dismiss ${reports}`,
            description: "The listing stays as it is. Each reporter is told that it meets the rules.",
            confirm: "Dismiss",
            minLength: 0,
            placeholder: "For the activity log",
            run: (note) => post(url, { action: "dismiss", note }, "Reports dismissed"),
          })
        }
      >
        <X className="h-4 w-4" /> Dismiss
      </Button>
      {exists && (
        <>
          <Button
            size="sm"
            variant="secondary"
            disabled={busy}
            onClick={() =>
              dialog.open({
                title: "Pause listing",
                description: "The listing leaves search at once. The owner cannot resume it; editing it sends it back to the review queue.",
                confirm: "Pause listing",
                presets: ["Already rented", "Details need checking", "Photos need checking"],
                initial: "Paused after tenant reports",
                placeholder: "Shown to the owner",
                run: (note) => post(url, { action: "pause", note }, "Listing paused, reporters told"),
              })
            }
          >
            <Pause className="h-4 w-4" /> Pause
          </Button>
          <Button
            size="sm"
            variant="danger"
            disabled={busy}
            onClick={() =>
              dialog.open({
                title: "Remove listing",
                description: "Use this for scams, fake listings and rule breaks. The listing is taken down and the owner is told why.",
                confirm: "Remove listing",
                danger: true,
                presets: LISTING_REASONS,
                placeholder: "Shown to the owner",
                run: (note) => post(url, { action: "remove", note }, "Listing removed, reporters told"),
              })
            }
          >
            <Ban className="h-4 w-4" /> Remove
          </Button>
        </>
      )}
      {dialog.render(busy)}
    </div>
  );
}

/* ---------------- National ID ---------------- */

export function RevealNid({ userId, last4 }: { userId: string; last4: string }) {
  const [nid, setNid] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const reveal = async () => {
    setBusy(true);
    const res = await fetch(`/api/admin/identity/${userId}/reveal`, { method: "POST" });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return toast.error(data.error ?? "Could not show the number.");
    setNid(data.nid);
  };
  if (nid) return <span className="num font-mono tracking-wide">{nid}</span>;
  return (
    <span className="inline-flex items-center gap-2">
      <span className="num font-mono tracking-wide text-ink-500">•••• •••• {last4 || "????"}</span>
      <button type="button" onClick={reveal} disabled={busy} className="inline-flex items-center gap-1 text-xs font-medium text-brand-700 hover:underline disabled:opacity-50">
        <Eye className="h-3.5 w-3.5" /> {busy ? "Opening…" : "Show"}
      </button>
    </span>
  );
}

export function IdentityActions({ userId, name }: { userId: string; name: string }) {
  const { post, busy } = useAdminPost();
  const dialog = useDialog();
  const url = `/api/admin/identity/${userId}`;
  return (
    <div className="flex shrink-0 gap-2 lg:flex-col">
      <Button size="sm" disabled={busy} onClick={() => post(url, { action: "approve" }, "ID verified")}>
        <ShieldCheck className="h-4 w-4" /> Verify
      </Button>
      <Button
        size="sm"
        variant="danger"
        disabled={busy}
        onClick={() =>
          dialog.open({
            title: "Reject ID submission",
            description: (
              <>
                {name} is told why and can submit again.
              </>
            ),
            confirm: "Reject",
            danger: true,
            presets: ["Photo is blurry", "Name does not match the card", "NID number does not match", "Date of birth does not match", "Card is expired or damaged", "Selfie does not match the card"],
            placeholder: "Shown to the user",
            run: (note) => post(url, { action: "reject", note }, "Rejected, user told why"),
          })
        }
      >
        <X className="h-4 w-4" /> Reject
      </Button>
      {dialog.render(busy)}
    </div>
  );
}

/* ---------------- Listings (any state) ---------------- */

type ListingAction = "reinstate" | "pause" | "takedown";
const LISTING_ACTIONS: Record<ListingAction, { label: string; help: string; danger?: boolean; needsReason: boolean; done: string }> = {
  reinstate: { label: "Reinstate", help: "Goes live again for 30 days. Whoever manages it is told.", needsReason: false, done: "Listing is live again" },
  pause: { label: "Pause", help: "Leaves search at once. It cannot simply be resumed; editing it sends it to the review queue.", needsReason: true, done: "Listing paused" },
  takedown: { label: "Take down", help: "Removed from ToLet Dhaka. The owner, or the agent managing it, is told why and can fix it and resubmit.", danger: true, needsReason: true, done: "Listing taken down" },
};

/** One "Moderate" button per listing row; the dialog offers only the actions valid for its current state. */
export function ListingModeration({ listingId, title, status, held }: { listingId: string; title: string; status: string; held: boolean }) {
  const [open, setOpen] = useState(false);
  const available = (Object.keys(LISTING_ACTIONS) as ListingAction[]).filter((a) =>
    a === "reinstate" ? held && ["paused", "rejected"].includes(status) : a === "pause" ? status === "live" : ["live", "paused", "pending", "expired"].includes(status),
  );
  if (!available.length) return <span className="text-xs text-ink-400">No actions</span>;
  return (
    <>
      <Button size="sm" variant="secondary" onClick={() => setOpen(true)}>
        <Gavel className="h-3.5 w-3.5" /> Moderate
      </Button>
      {open && <ModerateDialog listingId={listingId} title={title} available={available} onClose={() => setOpen(false)} />}
    </>
  );
}

function ModerateDialog({ listingId, title, available, onClose }: { listingId: string; title: string; available: ListingAction[]; onClose: () => void }) {
  const { post, busy } = useAdminPost();
  const [action, setAction] = useState<ListingAction>(available[0]);
  const [note, setNote] = useState("");
  const spec = LISTING_ACTIONS[action];
  const ok = !spec.needsReason || note.trim().length >= 3;
  return (
    <Modal title="Moderate listing" onClose={onClose}>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (ok && (await post(`/api/admin/listings/${listingId}`, { action, note: note.trim() }, spec.done))) onClose();
        }}
      >
        <p className="text-sm font-semibold text-ink-900">{title}</p>
        <fieldset className="mt-4 space-y-2">
          <legend className="label">Action</legend>
          {available.map((a) => (
            <label key={a} className="flex cursor-pointer gap-3 rounded-lg border border-ink-200 px-3.5 py-2.5 has-[:checked]:border-ink-900 has-[:checked]:bg-ink-50">
              <input type="radio" name="action" value={a} checked={action === a} onChange={() => setAction(a)} className="mt-1 accent-ink-900" />
              <span>
                <span className={`block text-sm font-medium ${LISTING_ACTIONS[a].danger ? "text-red-700" : "text-ink-900"}`}>{LISTING_ACTIONS[a].label}</span>
                <span className="block text-[13px] leading-snug text-ink-500">{LISTING_ACTIONS[a].help}</span>
              </span>
            </label>
          ))}
        </fieldset>
        {spec.needsReason && (
          <div className="mt-4 flex flex-wrap gap-1.5">
            {LISTING_REASONS.map((r) => (
              <button key={r} type="button" className="chip px-2.5 py-1 text-xs" data-active={note === r} onClick={() => setNote(r)}>
                {r}
              </button>
            ))}
          </div>
        )}
        <label className="mt-4 block">
          <span className="label">{spec.needsReason ? "Reason, shown to the owner or agent" : "Note (optional)"}</span>
          <textarea className="input" rows={3} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder={spec.needsReason ? "Shown to the owner" : "For the activity log"} />
        </label>
        <div className="mt-5 flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant={spec.danger ? "danger" : "primary"} disabled={!ok || busy}>
            {busy ? "Saving…" : spec.label}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

/* ---------------- Users ---------------- */

export function UserModeration({ userId, name, suspended }: { userId: string; name: string; suspended: boolean }) {
  const { post, busy } = useAdminPost();
  const dialog = useDialog();
  const url = `/api/admin/users/${userId}`;
  return (
    <>
      {suspended ? (
        <Button
          variant="secondary"
          disabled={busy}
          onClick={() =>
            dialog.open({
              title: `Restore ${name}`,
              description: "They can sign in again. Listings paused by the suspension stay paused until they resume them.",
              confirm: "Restore account",
              minLength: 0,
              placeholder: "For the activity log",
              run: (note) => post(url, { action: "reinstate", note }, "Account restored"),
            })
          }
        >
          <ShieldCheck className="h-4 w-4" /> Restore account
        </Button>
      ) : (
        <Button
          variant="danger"
          disabled={busy}
          onClick={() =>
            dialog.open({
              title: `Suspend ${name}`,
              description: "They are signed out at once and cannot sign in. Their live listings are paused, and upcoming viewings are cancelled with a warning to the other person.",
              confirm: "Suspend account",
              danger: true,
              presets: ["Advance-fee scam", "Fake listings", "Broker posing as owner", "Harassment", "Repeated rule breaks"],
              placeholder: "Recorded in the activity log",
              run: (note) => post(url, { action: "suspend", note }, "Account suspended"),
            })
          }
        >
          <ShieldOff className="h-4 w-4" /> Suspend account
        </Button>
      )}
      {dialog.render(busy)}
    </>
  );
}

/* ---------------- Flagged messages ---------------- */

export function MessageActions({ messageId, sender }: { messageId: string; sender: string }) {
  const { post, busy } = useAdminPost();
  const dialog = useDialog();
  const url = `/api/admin/messages/${messageId}`;
  return (
    <div className="flex shrink-0 gap-2 lg:flex-col">
      <Button size="sm" variant="secondary" disabled={busy} onClick={() => post(url, { action: "clear" }, "Marked as a false alarm")}>
        <Check className="h-4 w-4" /> False alarm
      </Button>
      <Button
        size="sm"
        variant="danger"
        disabled={busy}
        onClick={() =>
          dialog.open({
            title: `Suspend ${sender}`,
            description: "Confirms this as a scam attempt. The sender is signed out, their listings are paused and their upcoming viewings are cancelled.",
            confirm: "Suspend sender",
            danger: true,
            presets: ["Asked for money before a visit", "Asked for a booking fee", "Impersonating the owner"],
            placeholder: "Recorded in the activity log",
            run: (note) => post(url, { action: "suspend", note }, "Sender suspended"),
          })
        }
      >
        <ShieldOff className="h-4 w-4" /> Suspend sender
      </Button>
      {dialog.render(busy)}
    </div>
  );
}

/* ---------------- Reviews ---------------- */

export function ReviewModeration({ reviewId, hidden }: { reviewId: string; hidden: boolean }) {
  const { post, busy } = useAdminPost();
  const dialog = useDialog();
  const url = `/api/admin/reviews/${reviewId}`;
  return (
    <>
      {hidden ? (
        <Button size="sm" variant="secondary" disabled={busy} onClick={() => post(url, { action: "publish" }, "Review restored")}>
          <RotateCcw className="h-3.5 w-3.5" /> Restore
        </Button>
      ) : (
        <Button
          size="sm"
          variant="danger"
          disabled={busy}
          onClick={() =>
            dialog.open({
              title: "Hide review",
              description: "Hidden reviews no longer count towards the person's ratings. Hide only reviews that break the rules, not ones that are just negative.",
              confirm: "Hide review",
              danger: true,
              presets: ["Abusive language", "Shares personal details", "Not about the tenancy", "Threat or harassment"],
              placeholder: "Recorded in the activity log",
              run: (note) => post(url, { action: "hide", note }, "Review hidden"),
            })
          }
        >
          <X className="h-3.5 w-3.5" /> Hide
        </Button>
      )}
      {dialog.render(busy)}
    </>
  );
}
