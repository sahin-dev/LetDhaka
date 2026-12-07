"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import Link from "next/link";
import { CalendarCheck, CalendarDays, Flag, Info, MessageSquare, Phone, Share2, ShieldAlert } from "lucide-react";
import { BookingModal } from "@/components/booking";
import { toast } from "sonner";
import { SwitchAccountButton } from "@/components/account-switch";
import { FavouriteButton } from "@/components/favourite-button";
import { Modal } from "@/components/modal";
import { Button, ButtonLink, cn } from "@/components/ui";
import { AGENT_ONLY_REASONS, ELIGIBILITY, ELIGIBILITY_KEYS, OWNER_ONLY_REASONS, REPORT_REASONS, VIEWING_STATUS, type Eligibility, type ReportReason, type ViewingStatus } from "@/lib/constants";
import { formatBDT, formatPhone } from "@/lib/format";

type Props = {
  listingId: string;
  title: string;
  rent: number;
  serviceCharge: number;
  utilityEstimate: number;
  totalMonthlyCost: number;
  advanceMonths: number;
  negotiable: boolean;
  allowCall: boolean;
  callFrom: string;
  callTo: string;
  eligibility: Eligibility[];
  signedIn: boolean;
  /** Manages this listing: its agent, or the owner where there is no agent. */
  isHandler: boolean;
  /** Owns the home, but an agent manages it. */
  isClientOwner: boolean;
  handlerMode: "landlord" | "agent";
  /** Null when the owner handles the listing. */
  agentName: string | null;
  charge: { rate: string; payer: string; amount: number; tenant: number; owner: number } | null;
  viewer: "guest" | "tenant" | "landlord" | "agent" | "admin";
  saved: boolean;
  conversationId: string | null;
  userName: string;
  defaultHousehold: Eligibility | null;
  available: boolean;
  upcomingViewing: { when: string; status: ViewingStatus } | null;
  queue: { total: number; position: number | null };
};

const ordinal = (n: number) => {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] || s[v] || s[0]}`;
};

export function ContactPanel(p: Props) {
  const router = useRouter();
  const involved = p.isHandler || p.isClientOwner;
  const renter = !involved && (p.viewer === "guest" || p.viewer === "tenant");
  const handler = p.agentName ? "agent" : "owner";
  const base = p.handlerMode === "agent" ? "/agent" : "/dashboard";
  const [modal, setModal] = useState<null | "lead" | "report" | "visit">(null);
  const [phone, setPhone] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const requireLogin = () => {
    router.push(`/login?next=/listings/${p.listingId}`);
  };

  const revealPhone = async () => {
    if (!p.signedIn) return requireLogin();
    setBusy(true);
    const res = await fetch(`/api/listings/${p.listingId}/phone`, { method: "POST" });
    const data = await res.json();
    setBusy(false);
    if (!res.ok) return toast.error(data.error);
    setPhone(data.phone);
  };

  const share = async () => {
    const url = location.href;
    if (navigator.share) {
      await navigator.share({ title: p.title, url }).catch(() => {});
    } else {
      await navigator.clipboard.writeText(url);
      toast.success("Link copied");
    }
  };

  const advance = p.rent * p.advanceMonths;

  return (
    <div className="card overflow-hidden">
      <div className="p-6">
        <div className="flex items-baseline gap-1.5">
          <span className="num text-[30px] font-semibold tracking-[-0.02em] text-ink-900">{formatBDT(p.rent)}</span>
          <span className="text-sm text-ink-500">/ month</span>
          {p.negotiable && <span className="ml-auto text-xs font-medium text-ink-500">Negotiable</span>}
        </div>

        <dl className="num mt-4 text-sm">
          <div className="kv">
            <dt>Rent</dt>
            <dd>{formatBDT(p.rent)}</dd>
          </div>
          <div className="kv">
            <dt>Service charge</dt>
            <dd>{p.serviceCharge ? formatBDT(p.serviceCharge) : "Included"}</dd>
          </div>
          <div className="kv">
            <dt>Utilities, estimated</dt>
            <dd>{p.utilityEstimate ? formatBDT(p.utilityEstimate) : "Included"}</dd>
          </div>
          <div className="kv !border-ink-900">
            <dt className="!font-medium !text-ink-900">Total each month</dt>
            <dd className="!font-semibold">{formatBDT(p.totalMonthlyCost)}</dd>
          </div>
          <div className="kv">
            <dt>
              Advance, {p.advanceMonths} {p.advanceMonths === 1 ? "month" : "months"}
            </dt>
            <dd>{advance ? formatBDT(advance) : "None"}</dd>
          </div>
        </dl>

        {p.charge && <Charge charge={p.charge} />}

        {p.isHandler && p.viewer !== p.handlerMode && p.viewer !== "admin" ? (
          <AccountNote title="This is your listing" body={`Editing it and preparing agreements happen in your ${p.handlerMode === "agent" ? "agent" : "owner"} account.`}>
            <SwitchAccountButton to={p.handlerMode} next={`/listings/${p.listingId}`} className="w-full" />
          </AccountNote>
        ) : p.isClientOwner ? (
          <AccountNote title="An agent handles this home" body="Enquiries, visits and the draft agreement are done by your agent. You confirm the arrangement and sign the agreement.">
            {p.viewer === "landlord" ? (
              <ButtonLink href="/dashboard#agents" variant="secondary" className="w-full">
                See the arrangement
              </ButtonLink>
            ) : (
              <SwitchAccountButton to="landlord" next="/dashboard#agents" variant="secondary" className="w-full" />
            )}
          </AccountNote>
        ) : !p.isHandler && (p.viewer === "landlord" || p.viewer === "agent") ? (
          <AccountNote title={`You are in your ${p.viewer === "agent" ? "agent" : "owner"} account`} body="Booking viewings, sending enquiries and saving homes happen in your tenant account.">
            <SwitchAccountButton to="tenant" next={`/listings/${p.listingId}`} variant="secondary" className="w-full" />
          </AccountNote>
        ) : p.viewer === "admin" ? (
          <AccountNote title="Admin view" body="Tenant and owner actions are hidden in admin accounts.">
            <ButtonLink href="/admin" variant="secondary" className="w-full">
              Back to admin console
            </ButtonLink>
          </AccountNote>
        ) : p.isHandler ? (
          <div className="mt-5 space-y-2">
            <ButtonLink href={`${base}/listings/${p.listingId}/edit`} variant="dark" className="w-full">
              Edit listing
            </ButtonLink>
            <ButtonLink href={`/agreements/new?listing=${p.listingId}`} variant="secondary" className="w-full">
              Prepare an agreement
            </ButtonLink>
            {p.queue.total > 0 && (
              <p className="pt-1 text-center text-[13px] text-ink-500">
                {p.queue.total} {p.queue.total === 1 ? "person is" : "people are"} lined up to view this home.
              </p>
            )}
          </div>
        ) : !p.available ? (
          <p className="mt-5 rounded-lg bg-ink-100 px-4 py-3 text-sm text-ink-700">This home is no longer available.</p>
        ) : (
          <div className="mt-5 space-y-2">
            {p.upcomingViewing ? (
              <Link href="/viewings" className="block rounded-lg border border-ink-900 px-4 py-3 text-sm transition-colors hover:bg-ink-50">
                <span className="flex items-center gap-2 font-medium text-ink-900">
                  <CalendarCheck className="h-4 w-4" />
                  Visit · {p.upcomingViewing.when}
                </span>
                <span className="mt-0.5 block text-[13px] text-ink-500">
                  {VIEWING_STATUS[p.upcomingViewing.status]}
                  {p.queue.position ? ` · you are ${ordinal(p.queue.position)} of ${p.queue.total} in line` : ""}
                </span>
              </Link>
            ) : (
              <Button variant="dark" size="lg" className="w-full" onClick={() => (p.signedIn ? setModal("visit") : requireLogin())}>
                <CalendarDays className="h-4 w-4" /> Book a visit
              </Button>
            )}
            {p.conversationId ? (
              <ButtonLink href={`/messages/${p.conversationId}`} variant="secondary" size="lg" className="w-full">
                <MessageSquare className="h-4 w-4" /> Continue conversation
              </ButtonLink>
            ) : (
              <Button variant="secondary" size="lg" className="w-full" onClick={() => (p.signedIn ? setModal("lead") : requireLogin())}>
                <MessageSquare className="h-4 w-4" /> Message the {handler}
              </Button>
            )}
            {p.allowCall &&
              (phone ? (
                <a href={`tel:${phone}`} className="num flex h-12 w-full items-center justify-center gap-2 rounded-lg border border-ink-300 font-medium text-ink-900">
                  <Phone className="h-4 w-4" /> {formatPhone(phone)}
                </a>
              ) : (
                <Button variant="ghost" className="w-full" onClick={revealPhone} disabled={busy}>
                  <Phone className="h-4 w-4" /> Show phone number
                </Button>
              ))}
            <p className="pt-1 text-center text-xs text-ink-500">{p.allowCall ? `Takes calls ${p.callFrom}–${p.callTo}` : `This ${handler} prefers messages`}</p>
          </div>
        )}
      </div>

      {renter && p.available && (
        <div className="border-t border-ink-100 bg-ink-50/60 px-6 py-3.5 text-[13px]">
          {p.queue.total === 0 ? (
            <span className="text-ink-600">No one has booked a viewing yet. You would be first in line.</span>
          ) : p.queue.position ? (
            <span className="text-ink-700">
              <b className="font-semibold text-ink-900">You are {ordinal(p.queue.position)} in line.</b> {p.queue.total} {p.queue.total === 1 ? "person has" : "people have"} asked to view this home.
            </span>
          ) : (
            <span className="text-ink-700">
              <b className="num font-semibold text-ink-900">
                {p.queue.total} {p.queue.total === 1 ? "person has" : "people have"}
              </b>{" "}
              asked to view this home. Book now to be {ordinal(p.queue.total + 1)} in line.
            </span>
          )}
        </div>
      )}

      {renter && (
        <div className="flex items-center justify-between border-t border-ink-100 px-4 py-2">
          <FavouriteButton listingId={p.listingId} initial={p.saved} variant="button" />
          <div className="flex">
            <button onClick={share} className="inline-flex h-9 items-center gap-1.5 rounded-md px-2.5 text-[13px] font-medium text-ink-600 hover:bg-ink-100 hover:text-ink-900">
              <Share2 className="h-4 w-4" /> Share
            </button>
            <button
              onClick={() => (p.signedIn ? setModal("report") : requireLogin())}
              className="inline-flex h-9 items-center gap-1.5 rounded-md px-2.5 text-[13px] font-medium text-ink-600 hover:bg-ink-100 hover:text-ink-900"
            >
              <Flag className="h-4 w-4" /> Report
            </button>
          </div>
        </div>
      )}

      {modal === "lead" && <LeadModal {...p} onClose={() => setModal(null)} />}
      {modal === "visit" && <BookingModal listingId={p.listingId} userName={p.userName} onClose={() => setModal(null)} />}
      {modal === "report" && <ReportModal listingId={p.listingId} agented={!!p.agentName} onClose={() => setModal(null)} />}
    </div>
  );
}


function LeadModal(p: Props & { onClose: () => void }) {
  const router = useRouter();
  const handler = p.agentName ? "agent" : "owner";
  const nextMonth = new Date();
  nextMonth.setMonth(nextMonth.getMonth() + 1);
  const [form, setForm] = useState({
    name: p.userName,
    householdType: (p.defaultHousehold && (p.eligibility.length === 0 || p.eligibility.includes(p.defaultHousehold)) ? p.defaultHousehold : p.eligibility[0] ?? "family") as Eligibility,
    members: "2",
    occupation: "",
    moveIn: `${nextMonth.getFullYear()}-${String(nextMonth.getMonth() + 1).padStart(2, "0")}`,
    message: "Assalamu alaikum. I am interested in this home. Is it still available? I would like to arrange a visit.",
  });
  const [busy, setBusy] = useState(false);
  const quick = ["Is it still available?", "Can I visit this Friday?", "Is the rent negotiable?", "Is gas line available?"];
  const mismatch = p.eligibility.length > 0 && !p.eligibility.includes(form.householdType);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const res = await fetch(`/api/listings/${p.listingId}/contact`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        message: form.message,
        householdType: form.householdType,
        members: Number(form.members) || null,
        occupation: form.occupation,
        moveIn: form.moveIn,
        ...(p.userName ? {} : { name: form.name }),
      }),
    });
    const data = await res.json();
    setBusy(false);
    if (!res.ok) return toast.error(data.error);
    toast.success(`Message sent to the ${handler}`);
    router.push(`/messages/${data.conversationId}`);
  };

  return (
    <Modal title={p.agentName ? `Message ${p.agentName}` : "Message the owner"} onClose={p.onClose}>
      <form onSubmit={submit} className="space-y-4">
        <p className="text-sm text-ink-500">
          {p.agentName ? "The agent answers for the owner." : "Owners reply faster when they know who is moving in."} Your phone number stays private.
        </p>
        {p.charge && <Charge charge={p.charge} />}
        {!p.userName && (
          <div>
            <label className="label" htmlFor="lead-name">Your name</label>
            <input id="lead-name" className="input" required minLength={2} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </div>
        )}
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label" htmlFor="lead-who">Who’s moving</label>
            <select id="lead-who" className="input" value={form.householdType} onChange={(e) => setForm({ ...form, householdType: e.target.value as Eligibility })}>
              {ELIGIBILITY_KEYS.map((k) => (
                <option key={k} value={k}>{ELIGIBILITY[k]}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="lead-members">People</label>
            <input id="lead-members" className="input" inputMode="numeric" value={form.members} onChange={(e) => setForm({ ...form, members: e.target.value.replace(/\D/g, "").slice(0, 2) })} />
          </div>
          <div>
            <label className="label" htmlFor="lead-job">Occupation</label>
            <input id="lead-job" className="input" placeholder="e.g. Banker, student" value={form.occupation} onChange={(e) => setForm({ ...form, occupation: e.target.value })} />
          </div>
          <div>
            <label className="label" htmlFor="lead-move">Move-in month</label>
            <input id="lead-move" type="month" className="input" value={form.moveIn} onChange={(e) => setForm({ ...form, moveIn: e.target.value })} />
          </div>
        </div>
        {mismatch && (
          <div className="flex gap-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
            <Info className="mt-0.5 h-4 w-4 shrink-0" /> This home is listed for {p.eligibility.map((e) => ELIGIBILITY[e].toLowerCase()).join(", ")}.
          </div>
        )}
        <div>
          <label className="label" htmlFor="lead-msg">Message</label>
          <textarea id="lead-msg" className="input" rows={4} required value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} />
          <div className="mt-2 flex flex-wrap gap-1.5">
            {quick.map((q) => (
              <button type="button" key={q} className="chip px-3 py-1.5 text-xs" onClick={() => setForm({ ...form, message: q })}>
                {q}
              </button>
            ))}
          </div>
        </div>
        <div className="flex gap-2 rounded-lg bg-ink-50 p-3 text-xs text-ink-600">
          <ShieldAlert className="h-4 w-4 shrink-0 text-ink-500" />
          {handler === "agent"
            ? "Pay nothing for visits or booking. The agent’s charge is due only after you and the owner sign the agreement."
            : "Never pay an advance or booking fee before you visit the home and see the owner’s documents."}
        </div>
        <Button type="submit" size="lg" className="w-full" disabled={busy}>
          {busy ? "Sending…" : "Send message"}
        </Button>
      </form>
    </Modal>
  );
}

/** The agent's charge in taka, shown before the first message. */
function Charge({ charge }: { charge: NonNullable<Props["charge"]> }) {
  return (
    <div className="mt-4 rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-950">
      <div className="flex items-baseline justify-between gap-3">
        <span className="font-medium">Agent’s charge</span>
        <span className="num font-semibold">{formatBDT(charge.amount)}</span>
      </div>
      <p className="mt-1 text-[13px] leading-relaxed">
        {charge.rate}, {charge.payer}. {charge.tenant ? <>As the tenant you would pay <b className="num">{formatBDT(charge.tenant)}</b>, only after the agreement is signed.</> : "The tenant pays nothing to the agent."}
      </p>
    </div>
  );
}

function ReportModal({ listingId, agented, onClose }: { listingId: string; agented: boolean; onClose: () => void }) {
  const hidden: readonly string[] = agented ? OWNER_ONLY_REASONS : AGENT_ONLY_REASONS;
  const [reason, setReason] = useState<ReportReason>("rented");
  const [details, setDetails] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const res = await fetch(`/api/listings/${listingId}/report`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reason, details }),
    });
    const data = await res.json();
    setBusy(false);
    if (!res.ok) return toast.error(data.error);
    toast.success("Thanks. Our team will review this listing.");
    onClose();
  };
  return (
    <Modal title="Report this listing" onClose={onClose}>
      <form onSubmit={submit} className="space-y-2">
        {(Object.keys(REPORT_REASONS) as ReportReason[]).filter((k) => !hidden.includes(k)).map((k) => (
          <label key={k} className={cn("flex cursor-pointer items-center gap-3 rounded-lg border px-4 py-3 text-[15px] transition", reason === k ? "border-ink-900 bg-ink-50" : "border-ink-200 hover:bg-ink-50")}>
            <input type="radio" name="reason" className="accent-brand-700" checked={reason === k} onChange={() => setReason(k)} />
            {REPORT_REASONS[k]}
          </label>
        ))}
        <textarea className="input mt-2" rows={3} placeholder="Anything else we should know? (optional)" value={details} onChange={(e) => setDetails(e.target.value)} />
        <Button type="submit" className="mt-2 w-full" disabled={busy}>
          Submit report
        </Button>
      </form>
    </Modal>
  );
}

function AccountNote({ title, body, children }: { title: string; body: string; children: React.ReactNode }) {
  return (
    <div className="mt-5 rounded-lg border border-ink-200 bg-ink-50 p-4">
      <div className="text-sm font-semibold text-ink-900">{title}</div>
      <p className="mt-1 text-[13px] leading-relaxed text-ink-600">{body}</p>
      <div className="mt-3">{children}</div>
    </div>
  );
}
