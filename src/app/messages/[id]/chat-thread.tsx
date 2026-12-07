"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { AlertTriangle, ArrowLeft, ArrowUp, Briefcase, CalendarCheck, CalendarDays, Check, FileSignature, MapPin, Users } from "lucide-react";
import { toast } from "sonner";
import { BookingModal } from "@/components/booking";
import { Avatar, cn } from "@/components/ui";
import {
  AGREEMENT_STATUS,
  ELIGIBILITY,
  LEAD_STATUS,
  LISTING_STATUS,
  VIEWING_STATUS,
  type AgreementStatus,
  type Eligibility,
  type LeadStatus,
  type ListingStatus,
} from "@/lib/constants";
import { formatBDT, formatMonth } from "@/lib/format";

type Msg = { id: string; body: string; mine: boolean; flagged: boolean; kind: "text" | "system"; createdAt: string };

type Props = {
  conversationId: string;
  role: "tenant" | "landlord";
  otherName: string;
  userName: string;
  status: string;
  viewing: { when: string; status: "requested" | "confirmed"; waitingOn: "tenant" | "landlord" } | null;
  agreement: { id: string; number: string; status: AgreementStatus } | null;
  trust: ReactNode;
  verified: { phone: boolean; id: boolean } | null;
  lead: { householdType: string; members: number | null; occupation: string; moveIn: string | null };
  /** An agent handles the owner's side of this chat. */
  agented: boolean;
  /** Whether the handling side of this chat still handles the listing. */
  current: boolean;
  charge: string | null;
  listing: { id: string; title: string; image: string | null; rent: number; status: string; address: string } | null;
  initial: Msg[];
};

const QUICK = {
  tenant: ["Is it still available?", "Can I visit this weekend?", "What is the exact address?", "Is the rent negotiable?"],
  landlord: ["Yes, it is available.", "Please book a viewing slot on the listing.", "Please verify your National ID in your profile.", "Sorry, it has been rented."],
};

function dayLabel(iso: string) {
  const d = new Date(iso);
  const today = new Date();
  const yest = new Date(Date.now() - 86_400_000);
  if (d.toDateString() === today.toDateString()) return "Today";
  if (d.toDateString() === yest.toDateString()) return "Yesterday";
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "long" });
}

export function ChatThread({ conversationId, role, otherName, userName, status: initialStatus, lead, listing, initial, viewing, agreement, trust, verified, agented, current, charge }: Props) {
  const router = useRouter();
  const [booking, setBooking] = useState(false);
  const [creating, setCreating] = useState(false);
  const [messages, setMessages] = useState<Msg[]>(initial);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [status, setStatus] = useState(initialStatus);
  const bottom = useRef<HTMLDivElement>(null);
  const lastAt = useRef(initial.at(-1)?.createdAt ?? new Date(0).toISOString());

  useEffect(() => {
    bottom.current?.scrollIntoView({ block: "end" });
  }, [messages.length]);

  // Poll for new messages every 4 seconds (WebSockets are planned for release 2).
  useEffect(() => {
    let alive = true;
    const tick = async () => {
      const res = await fetch(`/api/conversations/${conversationId}/messages?after=${encodeURIComponent(lastAt.current)}`).catch(() => null);
      if (!alive || !res?.ok) return;
      const { messages: fresh } = (await res.json()) as { messages: Msg[] };
      if (fresh.length) {
        lastAt.current = fresh.at(-1)!.createdAt;
        setMessages((m) => {
          const ids = new Set(m.map((x) => x.id));
          return [...m, ...fresh.filter((x) => !ids.has(x.id))];
        });
        router.refresh();
      }
    };
    const t = setInterval(tick, 4000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [conversationId, router]);

  const send = async (body = text) => {
    const trimmed = body.trim();
    if (!trimmed || sending) return;
    setSending(true);
    const res = await fetch(`/api/conversations/${conversationId}/messages`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ body: trimmed }),
    });
    const data = await res.json();
    setSending(false);
    if (!res.ok) return toast.error(data.error);
    setText("");
    lastAt.current = data.message.createdAt;
    setMessages((m) => [...m, data.message]);
    router.refresh();
  };

  const updateStatus = async (s: string) => {
    setStatus(s);
    const res = await fetch(`/api/conversations/${conversationId}/status`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: s }),
    });
    if (!res.ok) toast.error("Could not update the lead.");
    else router.refresh();
  };

  const prepareAgreement = async () => {
    setCreating(true);
    const res = await fetch("/api/agreements", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ conversationId }),
    });
    const data = await res.json();
    setCreating(false);
    if (!res.ok) return toast.error(data.error);
    router.push(`/agreements/${data.id}`);
  };

  const withDays = messages.map((m, i) => ({
    m,
    day: dayLabel(m.createdAt),
    showDay: i === 0 || dayLabel(messages[i - 1].createdAt) !== dayLabel(m.createdAt),
  }));
  return (
    <div className="flex h-full flex-col">
      {/* Header */}
      <div className="flex items-center gap-3 border-b border-ink-100 px-4 py-3 sm:px-5">
        <Link href="/messages" className="flex h-9 w-9 items-center justify-center rounded-lg hover:bg-ink-100 md:hidden" aria-label="Back">
          <ArrowLeft className="h-5 w-5" />
        </Link>
        <Avatar name={otherName} />
        <div className="min-w-0 flex-1">
          <div className="truncate font-semibold text-ink-900">{otherName}</div>
          <div className="flex items-center gap-2 text-xs text-ink-500">
            {role === "tenant" ? (agented ? "Agent for the owner" : "Owner") : "Interested tenant"}
            {verified?.phone && (
              <span className="inline-flex items-center gap-0.5 text-brand-800">
                <Check className="h-3 w-3" strokeWidth={3} /> Phone
              </span>
            )}
            {verified?.id && (
              <span className="inline-flex items-center gap-0.5 text-brand-800">
                <Check className="h-3 w-3" strokeWidth={3} /> National ID
              </span>
            )}
          </div>
        </div>
        {role === "landlord" && (
          <select
            value={status}
            onChange={(e) => updateStatus(e.target.value)}
            className="h-8 rounded-md border border-ink-300/80 bg-white px-2 text-[13px] font-medium text-ink-800 outline-none focus:border-brand-600"
            aria-label="Lead status"
          >
            {(Object.keys(LEAD_STATUS) as LeadStatus[]).map((k) => (
              <option key={k} value={k}>
                {LEAD_STATUS[k]}
              </option>
            ))}
          </select>
        )}
      </div>

      {/* Listing + lead context */}
      {listing && (
        <div className="border-b border-ink-100 bg-ink-50 px-4 py-3 sm:px-5">
          <Link href={`/listings/${listing.id}`} className="flex items-center gap-3">
            <div className="h-11 w-14 shrink-0 overflow-hidden rounded-md bg-ink-100">{listing.image && <img src={listing.image} alt="" className="h-full w-full object-cover" />}</div>
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-medium text-ink-900">{listing.title}</div>
              <div className="flex flex-wrap items-center gap-x-2 text-xs text-ink-500">
                <span>{formatBDT(listing.rent)}/month</span>
                {listing.status !== "live" && <span className="font-semibold text-amber-700">· {LISTING_STATUS[listing.status as ListingStatus]}</span>}
                {listing.address && (
                  <span className="inline-flex items-center gap-1">
                    · <MapPin className="h-3 w-3" /> {listing.address}
                  </span>
                )}
              </div>
            </div>
          </Link>
          {role === "landlord" && (lead.householdType || lead.occupation || lead.moveIn) && (
            <div className="mt-2.5 flex flex-wrap gap-2 text-xs">
              {lead.householdType && (
                <span className="inline-flex items-center gap-1 rounded-md bg-white px-2 py-1 text-ink-700 ring-1 ring-ink-200">
                  <Users className="h-3.5 w-3.5" /> {ELIGIBILITY[lead.householdType as Eligibility] ?? lead.householdType}
                  {lead.members ? ` · ${lead.members} people` : ""}
                </span>
              )}
              {lead.occupation && (
                <span className="inline-flex items-center gap-1 rounded-md bg-white px-2 py-1 text-ink-700 ring-1 ring-ink-200">
                  <Briefcase className="h-3.5 w-3.5" /> {lead.occupation}
                </span>
              )}
              {lead.moveIn && (
                <span className="inline-flex items-center gap-1 rounded-md bg-white px-2 py-1 text-ink-700 ring-1 ring-ink-200">
                  <CalendarDays className="h-3.5 w-3.5" /> Moving {formatMonth(lead.moveIn)}
                </span>
              )}
            </div>
          )}
          <div className="mt-2.5 flex flex-wrap items-center gap-2 text-xs">
            {viewing ? (
              <Link href="/viewings" className="inline-flex items-center gap-1.5 rounded-md bg-white px-2 py-1 font-medium text-ink-900 ring-1 ring-ink-900 hover:bg-ink-50">
                <CalendarCheck className="h-3.5 w-3.5" />
                Visit {viewing.when} · {viewing.status === "requested" ? (viewing.waitingOn === role ? "Your reply needed" : VIEWING_STATUS.requested) : VIEWING_STATUS.confirmed}
              </Link>
            ) : (
              role === "tenant" &&
              current &&
              listing.status === "live" && (
                <button onClick={() => setBooking(true)} className="inline-flex items-center gap-1.5 rounded-md bg-ink-900 px-2 py-1 font-medium text-white hover:bg-ink-800">
                  <CalendarDays className="h-3.5 w-3.5" /> Book a visit
                </button>
              )
            )}
            {agreement ? (
              <Link href={`/agreements/${agreement.id}`} className="inline-flex items-center gap-1.5 rounded-md bg-white px-2 py-1 font-medium text-ink-800 ring-1 ring-ink-300 hover:bg-ink-50">
                <FileSignature className="h-3.5 w-3.5" /> Agreement {agreement.number} · {AGREEMENT_STATUS[agreement.status]}
              </Link>
            ) : (
              role === "landlord" &&
              current && (
                <button onClick={prepareAgreement} disabled={creating} className="inline-flex items-center gap-1.5 rounded-md bg-white px-2 py-1 font-medium text-ink-800 ring-1 ring-ink-300 hover:bg-ink-50 disabled:opacity-50">
                  <FileSignature className="h-3.5 w-3.5" /> {creating ? "Preparing…" : "Prepare rental agreement"}
                </button>
              )
            )}
          </div>
          {trust && (
            <details className="group mt-2.5">
              <summary className="inline-flex cursor-pointer list-none items-center gap-1.5 text-xs font-medium text-ink-700 hover:text-ink-900">
                About {otherName}: verification{role === "landlord" ? " and reviews from previous landlords" : ""}
                <span className="text-ink-500 group-open:hidden">· show</span>
                <span className="hidden text-ink-500 group-open:inline">· hide</span>
              </summary>
              <div className="mt-2">{trust}</div>
            </details>
          )}
        </div>
      )}
      {charge && <p className="border-b border-blue-100 bg-blue-50 px-4 py-2 text-xs leading-relaxed text-blue-950 sm:px-5">{charge}</p>}
      {booking && listing && <BookingModal listingId={listing.id} userName={userName} onClose={() => setBooking(false)} />}

      {/* Messages */}
      <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto px-4 py-5 sm:px-6">
        {withDays.map(({ m, day, showDay }) => {
          return (
            <div key={m.id}>
              {showDay && <div className="my-4 text-center text-[11px] font-medium uppercase tracking-wider text-ink-500">{day}</div>}
              {m.kind === "system" ? (
                <div className="my-2 flex justify-center">
                  <div className="max-w-[90%] border-y border-ink-200 px-3 py-1.5 text-center text-xs leading-relaxed text-ink-600">
                    <span>
                      <b className="font-medium text-ink-900">{m.mine ? "You" : otherName}</b> {m.body.charAt(0).toLowerCase() + m.body.slice(1)}
                      <span className="ml-1.5 text-ink-500">{new Date(m.createdAt).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}</span>
                    </span>
                  </div>
                </div>
              ) : (
              <div className={cn("flex", m.mine ? "justify-end" : "justify-start")}>
                <div className={cn("max-w-[80%] rounded-2xl px-3.5 py-2 text-[15px] leading-relaxed", m.mine ? "rounded-br-sm bg-ink-900 text-white" : "rounded-bl-sm border border-ink-200 bg-white text-ink-900")}>
                  <p className="whitespace-pre-wrap break-words">{m.body}</p>
                  <div className={cn("mt-0.5 text-right text-[11px]", m.mine ? "text-white/55" : "text-ink-500")}>
                    {new Date(m.createdAt).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}
                  </div>
                </div>
              </div>
              )}
              {m.flagged && (
                <div className={cn("mt-1 flex items-center gap-1.5 text-xs text-amber-700", m.mine ? "justify-end" : "justify-start")}>
                  <AlertTriangle className="h-3.5 w-3.5" /> Asking for money before a visit is a common scam. Never pay before seeing the home.
                </div>
              )}
            </div>
          );
        })}
        <div ref={bottom} />
      </div>

      {/* Composer */}
      <div className="border-t border-ink-100 p-3 sm:p-4">
        <div className="no-scrollbar mb-2 flex gap-1.5 overflow-x-auto">
          {QUICK[role].map((q) => (
            <button key={q} onClick={() => send(q)} className="chip shrink-0 px-3 py-1.5 text-xs" disabled={sending}>
              {q}
            </button>
          ))}
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            send();
          }}
          className="flex items-end gap-2"
        >
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                send();
              }
            }}
            rows={1}
            placeholder="Write a message…"
            className="input max-h-36 min-h-11 flex-1 resize-none py-2.5"
            aria-label="Message"
          />
          <button type="submit" disabled={!text.trim() || sending} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-ink-900 text-white transition hover:bg-ink-800 disabled:opacity-30" aria-label="Send">
            <ArrowUp className="h-5 w-5" />
          </button>
        </form>
      </div>
    </div>
  );
}
