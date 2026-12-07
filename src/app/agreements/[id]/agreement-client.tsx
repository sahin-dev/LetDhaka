"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ArrowLeft, Check, CheckCircle2, EyeOff, FileSignature, Lock, Minus, Pencil, Plus, Printer, ShieldAlert, ShieldCheck, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Modal } from "@/components/modal";
import { Badge, Button, ButtonLink, Notice, cn } from "@/components/ui";
import type { AgreementTerms, Verification } from "@/lib/agreements";
import { REVIEW_CRITERIA, type AgreementStatus } from "@/lib/constants";
import { formatBDT, formatLongDate, formatPhone, normalizePhone } from "@/lib/format";

type Props = {
  id: string;
  role: "landlord" | "tenant" | "agent";
  /** Prepares, edits and sends the text: the agent where there is one, otherwise the owner. */
  manages: boolean;
  agentCharge: { name: string; phone: string; rate: string; payer: string; amount: number; tenant: number; owner: number } | null;
  settlementId: string | null;
  number: string;
  status: AgreementStatus;
  statusLabel: string;
  revision: number;
  listingTitle: string;
  listingId: string;
  conversationId: string | null;
  terms: AgreementTerms;
  endDate: string;
  changeRequest: { note: string; at: string } | null;
  contentHash: string;
  seal: { hash: string; at: string } | null;
  verification: Verification | null;
  signatures: { party: "landlord" | "tenant"; name: string; phone: string; signedAt: string; method: string }[];
  events: { at: string; by: string; label: string; note: string }[];
  review: { done: boolean; open: boolean; opensOn: string } | null;
  hasTenant: boolean;
  tenancy: { status: "active" | "notice" | "ended" } | null;
  candidates: { conversationId: string; name: string; detail: string; selected: boolean; phoneVerified: boolean; idVerified: boolean }[];
  party: React.ReactNode;
};

const STEPS: { key: AgreementStatus[]; label: string }[] = [
  { key: ["draft", "changes_requested"], label: "Draft" },
  { key: ["sent"], label: "Tenant review" },
  { key: ["signing"], label: "Signing" },
  { key: ["executed"], label: "Rented" },
];

const dateLong = (ymd: string) => (ymd ? formatLongDate(`${ymd}T06:00:00Z`) : "—");

async function call(url: string, body: unknown, method = "POST") {
  const res = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error ?? "Something went wrong.");
  return data;
}

export function AgreementView(p: Props) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [dialog, setDialog] = useState<null | "sign" | "changes" | "cancel">(null);

  const preparer = p.agentCharge ? "agent" : "owner";

  const run = async (action: string, note = "") => {
    setBusy(true);
    try {
      await call(`/api/agreements/${p.id}/action`, { action, note });
      toast.success(
        { send: "Sent to the tenant", withdraw: "Withdrawn. You can edit it now.", accept: "Accepted. The text is now locked for signing.", request_changes: `Sent to the ${preparer}`, cancel: "Agreement cancelled" }[action] ?? "Done",
      );
      setDialog(null);
      router.refresh();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const mine = p.signatures.find((s) => s.party === p.role);
  const stepIndex = STEPS.findIndex((s) => s.key.includes(p.status));
  const editable = p.manages && ["draft", "changes_requested"].includes(p.status);
  const signedBy = (party: "landlord" | "tenant") => (p.signatures.some((s) => s.party === party) ? "signed" : "not signed yet");

  return (
    <div className="container-page py-8">
      <div className="print:hidden">
        <Link href="/agreements" className="inline-flex items-center gap-1 text-sm text-ink-500 hover:text-ink-900">
          <ArrowLeft className="h-4 w-4" /> Agreements
        </Link>
        <div className="mt-4 flex flex-col gap-5 border-b border-ink-200 pb-6 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="num font-mono text-[13px] text-ink-500">{p.number}</span>
              <Badge tone={p.status === "executed" ? "brand" : p.status === "cancelled" ? "neutral" : "amber"}>{p.statusLabel}</Badge>
            </div>
            <h1 className="mt-2 text-[28px] font-semibold leading-tight tracking-[-0.02em] text-ink-900">Rental agreement</h1>
            <p className="mt-1 text-sm text-ink-500">
              <Link href={`/listings/${p.listingId}`} className="hover:text-ink-900">
                {p.listingTitle}
              </Link>
              {p.conversationId && (
                <>
                  {" · "}
                  <Link href={`/messages/${p.conversationId}`} className="link">
                    Open chat
                  </Link>
                </>
              )}
            </p>
          </div>
          {p.status !== "cancelled" && (
            <ol className="flex items-center text-[13px]" aria-label="Progress">
              {STEPS.map((s, i) => (
                <li key={s.label} className="flex items-center">
                  <span className={cn("flex items-center gap-1.5", i <= stepIndex ? "text-ink-900" : "text-ink-500")}>
                    <span
                      className={cn(
                        "num flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-semibold",
                        i < stepIndex || p.status === "executed" ? "bg-brand-700 text-white" : i === stepIndex ? "bg-ink-900 text-white" : "border border-ink-300 text-ink-500",
                      )}
                    >
                      {i < stepIndex || p.status === "executed" ? <Check className="h-3 w-3" strokeWidth={3} /> : i + 1}
                    </span>
                    <span className={i === stepIndex ? "font-medium" : ""}>{s.label}</span>
                  </span>
                  {i < STEPS.length - 1 && <span className={cn("mx-2.5 h-px w-6", i < stepIndex ? "bg-brand-700" : "bg-ink-300")} />}
                </li>
              ))}
            </ol>
          )}
        </div>
      </div>

      <div className="mt-8 grid gap-8 lg:grid-cols-[minmax(0,1fr)_360px] print:block">
        <div className="min-w-0">
          {editing && editable ? (
            <Editor id={p.id} initial={p.terms} agented={!!p.agentCharge} onDone={() => setEditing(false)} />
          ) : (
            <Document p={p} />
          )}
        </div>

        <aside className="space-y-4 print:hidden lg:sticky lg:top-24 lg:self-start">
          {p.manages && p.status === "draft" && <TenantPicker id={p.id} candidates={p.candidates} hasTenant={p.hasTenant} tenantName={p.terms.tenantName} />}

          {/* What to do next */}
          <div className="card space-y-3 p-5">
            <div className="eyebrow">Next step</div>
            {p.status === "changes_requested" && p.changeRequest && (
              <Notice tone="amber" title={p.role === "tenant" ? "You asked for changes" : "The tenant asked for changes"}>
                {p.changeRequest.note}
              </Notice>
            )}

            {editable && !editing && (
              <>
                <p className="text-sm leading-relaxed text-ink-600">
                  {p.hasTenant ? "Check every detail, edit anything you need, then send it to the tenant to review." : "Choose the tenant above. You can edit the terms now and send it once the tenant is chosen."}
                </p>
                <Button variant="secondary" className="w-full" onClick={() => setEditing(true)}>
                  <Pencil className="h-4 w-4" /> Edit terms
                </Button>
                <Button className="w-full" onClick={() => run("send")} disabled={busy || !p.hasTenant}>
                  Send to tenant
                </Button>
              </>
            )}
            {editable && editing && <p className="text-sm text-ink-600">Save your changes, then send the agreement to the tenant.</p>}

            {!p.manages && p.role === "landlord" && p.status === "sent" && (
              <p className="text-sm leading-relaxed text-ink-600">Your agent sent this to the tenant. Read it now; you sign after the tenant accepts.</p>
            )}
            {!p.manages && p.role === "landlord" && p.status === "changes_requested" && <p className="text-sm text-ink-600">Your agent is revising it.</p>}

            {p.status === "sent" && p.manages && (
              <>
                <p className="text-sm text-ink-600">Waiting for the tenant to accept or ask for changes.</p>
                <Button variant="secondary" className="w-full" onClick={() => run("withdraw")} disabled={busy}>
                  Withdraw to edit
                </Button>
              </>
            )}
            {p.status === "sent" && p.role === "tenant" && (
              <>
                <p className="text-sm text-ink-600">
                  Read every clause. When you accept, the text is locked and both of you sign the same version. If anything is wrong, ask for changes.
                </p>
                <Button className="w-full" onClick={() => run("accept")} disabled={busy}>
                  <CheckCircle2 className="h-4 w-4" /> Accept terms
                </Button>
                <Button variant="secondary" className="w-full" onClick={() => setDialog("changes")} disabled={busy}>
                  Ask for changes
                </Button>
              </>
            )}

            {p.status === "signing" && p.role === "agent" && (
              <p className="text-sm leading-relaxed text-ink-600">
                The text is locked. Owner: {signedBy("landlord")}. Tenant: {signedBy("tenant")}. Only they can sign it.
              </p>
            )}
            {p.status === "signing" &&
              p.role !== "agent" &&
              (mine ? (
                <p className="flex items-start gap-2 text-sm text-ink-700">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-brand-700" /> You signed. Waiting for the {p.role === "landlord" ? "tenant" : "owner"} to sign.
                </p>
              ) : (
                <>
                  <p className="text-sm text-ink-600">The text is locked. Sign with a code sent to your phone.</p>
                  <Button className="w-full" onClick={() => setDialog("sign")}>
                    <FileSignature className="h-4 w-4" /> Sign agreement
                  </Button>
                </>
              ))}

            {p.status === "executed" && (
              <>
                <p className="flex items-start gap-2 text-sm leading-relaxed text-ink-700">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-brand-700" />
                  <span>
                    Signed by both parties. The home is rented
                    {p.tenancy?.status === "ended" ? " (this tenancy has now ended)" : p.tenancy?.status === "notice" ? " and notice has been given" : ""} and no longer appears in search.
                  </span>
                </p>
                {p.settlementId && (
                  <ButtonLink href={`/settlements/${p.settlementId}`} variant={p.role === "agent" ? "primary" : "secondary"} className="w-full">
                    Agent’s charge and receipts
                  </ButtonLink>
                )}
                {p.tenancy && p.role !== "agent" && (
                  <ButtonLink href={p.role === "tenant" ? "/my-home" : "/dashboard#tenancies"} className="w-full">
                    {p.role === "tenant" ? "Go to My home" : "Manage the tenancy"}
                  </ButtonLink>
                )}
                <Button variant="secondary" className="w-full" onClick={() => window.print()}>
                  <Printer className="h-4 w-4" /> Print or save as PDF
                </Button>
              </>
            )}

            {!["executed", "cancelled"].includes(p.status) && (
              <button onClick={() => setDialog("cancel")} className="w-full pt-1 text-center text-sm font-semibold text-red-700 hover:text-red-800">
                Cancel agreement
              </button>
            )}
            {p.status === "cancelled" && <p className="text-sm text-ink-600">This agreement was cancelled and cannot be signed.</p>}
          </div>

          {p.party && (
            <div>
              <div className="eyebrow mb-2">{p.role === "tenant" ? "Your landlord" : p.role === "agent" ? "Tenant" : "Your tenant"}</div>
              {p.party}
            </div>
          )}

          <Integrity p={p} />

          {p.review && p.role !== "agent" && <ReviewBox agreementId={p.id} role={p.role} review={p.review} />}

          <div className="card p-5">
            <div className="eyebrow">History</div>
            <ol className="mt-3 space-y-2.5 text-sm">
              {p.events.map((e, i) => (
                <li key={i} className="flex gap-2.5">
                  <span className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-ink-300" />
                  <span className="min-w-0">
                    <span className="text-ink-800">{e.label}</span>
                    {e.note && <span className="block text-ink-500">“{e.note}”</span>}
                    <span className="block text-xs text-ink-500">
                      {new Date(e.at).toLocaleString("en-GB", { timeZone: "Asia/Dhaka", dateStyle: "medium", timeStyle: "short" })}
                      {e.by && ` · ${e.by}`}
                    </span>
                  </span>
                </li>
              ))}
            </ol>
          </div>
        </aside>
      </div>

      {dialog === "sign" && p.role !== "agent" && <SignDialog id={p.id} expectedName={p.role === "landlord" ? p.terms.landlordName : p.terms.tenantName} onClose={() => setDialog(null)} />}
      {dialog === "changes" && (
        <NoteDialog
          title="Ask for changes"
          label={`What should the ${preparer} change?`}
          placeholder="e.g. Please make the notice period 1 month and add that the deposit is returned within 15 days."
          cta={`Send to the ${preparer}`}
          busy={busy}
          onClose={() => setDialog(null)}
          onSubmit={(n) => run("request_changes", n)}
        />
      )}
      {dialog === "cancel" && (
        <NoteDialog
          title="Cancel this agreement?"
          label="Reason (optional)"
          placeholder="e.g. We found another home"
          cta="Cancel agreement"
          danger
          busy={busy}
          onClose={() => setDialog(null)}
          onSubmit={(n) => run("cancel", n)}
        />
      )}
    </div>
  );
}

/* ---------------- The agreement as a document ---------------- */

function Document({ p }: { p: Props }) {
  const t = p.terms;
  const sig = (party: "landlord" | "tenant") => p.signatures.find((s) => s.party === party);
  return (
    <article className="rounded-md border border-ink-200 bg-white px-6 py-8 font-serif text-[16.5px] leading-[1.7] text-ink-800 shadow-card sm:px-14 sm:py-14 print:border-0 print:p-0 print:shadow-none">
      <header className="border-b border-ink-900 pb-6 text-center">
        <div className="font-sans text-[11px] font-medium uppercase tracking-[0.22em] text-ink-500">ToLet Dhaka · {p.number}</div>
        <h2 className="mt-3 text-[30px] leading-tight text-ink-900">Residential Tenancy Agreement</h2>
        {p.status !== "executed" && <div className="mt-1 font-sans text-xs text-ink-500">Revision {p.revision} · {p.statusLabel}</div>}
      </header>

      <section className="mt-6">
        <p>
          This agreement is made between <b>{t.landlordName || "—"}</b>
          {p.agentCharge ? "" : ` (phone ${t.landlordPhone || "—"})`}, the <b>Landlord</b>, and{" "}
          {t.tenantName ? <b>{t.tenantName}</b> : <span className="rounded bg-amber-100 px-1 font-sans text-sm text-amber-900">tenant not chosen yet</span>} (phone {t.tenantPhone || "—"}), the{" "}
          <b>Tenant</b>, for the premises described below.
        </p>
      </section>

      <Sec n={1} title="Premises">
        <p>{t.propertyAddress || "—"}</p>
        {t.propertyDescription && <p className="text-ink-600">{t.propertyDescription}</p>}
        {t.occupants && <p className="text-ink-600">To be occupied by {t.occupants} {t.occupants === 1 ? "person" : "people"}.</p>}
      </Sec>

      <Sec n={2} title="Term">
        <p>
          The tenancy starts on <b>{dateLong(t.startDate)}</b> and runs for <b>{t.termMonths} months</b>
          {p.endDate ? `, until ${dateLong(p.endDate)}` : ""}, unless ended earlier under clause 5 below.
        </p>
      </Sec>

      <Sec n={3} title="Rent, charges and deposit">
        <dl className="grid gap-x-8 gap-y-1.5 sm:grid-cols-2">
          <Item k="Monthly rent" v={formatBDT(t.monthlyRent)} />
          <Item k="Service charge" v={t.serviceCharge ? `${formatBDT(t.serviceCharge)} / month` : "None"} />
          <Item k="Security deposit (advance)" v={t.securityDeposit ? formatBDT(t.securityDeposit) : "None"} />
          <Item k="Rent due by" v={`Day ${t.rentDueDay} of each month`} />
          <Item k="Notice period" v={`${t.noticeMonths} ${t.noticeMonths === 1 ? "month" : "months"}`} />
        </dl>
        {t.utilities && <p className="mt-2 text-ink-600">Utilities: {t.utilities}</p>}
      </Sec>

      <Sec n={4} title="Terms and conditions">
        <ol className="list-decimal space-y-2 pl-5">
          {t.clauses.map((c, i) => (
            <li key={i}>{c}</li>
          ))}
        </ol>
      </Sec>

      {t.specialTerms && (
        <Sec n={5} title="Special terms">
          <p className="whitespace-pre-line">{t.specialTerms}</p>
        </Sec>
      )}

      {p.agentCharge && (
        <section className="mt-6 break-inside-avoid rounded-md border border-ink-300 p-4">
          <h3 className="mb-2 font-sans text-[13px] font-semibold uppercase tracking-[0.08em] text-ink-900">Agent and charge</h3>
          <p>
            <b>{p.agentCharge.name}</b>
            {p.agentCharge.phone ? ` (phone ${p.agentCharge.phone})` : ""} manages this letting for the Landlord and is not a party to the tenancy. The agent’s charge is{" "}
            <b>{formatBDT(p.agentCharge.amount)}</b> ({p.agentCharge.rate}, {p.agentCharge.payer}): Tenant {formatBDT(p.agentCharge.tenant)}, Landlord{" "}
            {formatBDT(p.agentCharge.owner)}. It becomes due only when both parties have signed.
          </p>
        </section>
      )}

      <section className="mt-12 grid gap-8 border-t border-ink-900 pt-6 sm:grid-cols-2">
        {(["landlord", "tenant"] as const).map((party) => {
          const s = sig(party);
          return (
            <div key={party}>
              <div className="font-sans text-[11px] font-medium uppercase tracking-[0.14em] text-ink-500">{party === "landlord" ? "Landlord" : "Tenant"}</div>
              {s ? (
                <div className="mt-2 border-b border-ink-400 pb-2">
                  <div className="font-serif text-2xl italic text-ink-900">{s.name}</div>
                  <div className="mt-1 font-sans text-xs leading-relaxed text-ink-500">
                    Signed electronically {new Date(s.signedAt).toLocaleString("en-GB", { timeZone: "Asia/Dhaka", dateStyle: "medium", timeStyle: "short" })} (Dhaka)
                    <br />
                    Identity confirmed by one-time code to {s.phone ? formatPhone(s.phone) : "the owner’s own number"}
                  </div>
                </div>
              ) : (
                <div className="mt-2 flex h-[76px] items-end border-b border-ink-300 pb-2 font-sans text-xs text-ink-500">Not signed yet</div>
              )}
            </div>
          );
        })}
      </section>

      {p.contentHash && (
        <footer className="mt-10 border-t border-ink-200 pt-4 font-sans text-[11px] leading-relaxed text-ink-500">
          Document fingerprint (SHA-256): <span className="break-all font-mono">{p.contentHash}</span>
          {p.seal && (
            <>
              <br />
              Seal: <span className="break-all font-mono">{p.seal.hash}</span>
            </>
          )}
          <br />
          Verify this copy at ToLet Dhaka with agreement number {p.number}.
        </footer>
      )}
      <p className="mt-6 font-sans text-[11px] leading-relaxed text-ink-500">
        This template is provided for convenience and is not legal advice. For registration or court use in Bangladesh, the parties may also need to execute the agreement on non-judicial stamp paper.
      </p>
    </article>
  );
}

function Sec({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <section className="mt-6 break-inside-avoid">
      <h3 className="mb-2 font-sans text-[13px] font-semibold uppercase tracking-[0.08em] text-ink-900">
        {n}. {title}
      </h3>
      <div className="space-y-1.5">{children}</div>
    </section>
  );
}

function Item({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex justify-between gap-3 border-b border-dotted border-ink-300 py-1">
      <dt className="text-ink-600">{k}</dt>
      <dd className="num font-sans text-[15px] font-medium text-ink-900">{v}</dd>
    </div>
  );
}

/* ---------------- Integrity ---------------- */

function Integrity({ p }: { p: Props }) {
  if (!p.verification) {
    return (
      <div className="card flex gap-3 p-5 text-sm text-ink-600">
        <Lock className="mt-0.5 h-4 w-4 shrink-0 text-ink-500" />
        <span>When the tenant accepts, the text is fingerprinted and locked. Nobody can change it after that, including the owner and ToLet Dhaka staff.</span>
      </div>
    );
  }
  const v = p.verification;
  return v.intact ? (
    <div className="card flex gap-3 border-brand-200 p-5 text-sm">
      <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-brand-700" />
      <div>
        <div className="font-semibold text-ink-900">{p.status === "executed" ? "Verified: unchanged since signing" : "Locked: text cannot change"}</div>
        <p className="mt-1 text-ink-600">
          The text matches its fingerprint
          {v.sealValid ? ", both signatures match it, and the seal is valid." : p.signatures.length ? " and the signature so far matches it." : "."}
        </p>
        <p className="mt-2 break-all font-mono text-[11px] text-ink-500">{p.contentHash}</p>
      </div>
    </div>
  ) : (
    <div className="card flex gap-3 border-red-200 bg-red-50 p-5 text-sm text-red-900">
      <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0" />
      <div>
        <div className="font-semibold">Integrity check failed</div>
        <p className="mt-1">
          {!v.termsMatch ? "The text no longer matches what was accepted." : !v.signaturesMatch ? "A signature does not match the accepted text." : "The seal is not valid."} Do not rely on this
          copy. Contact ToLet Dhaka support.
        </p>
      </div>
    </div>
  );
}

/* ---------------- Editor (owner, before sending) ---------------- */

function Editor({ id, initial, agented, onDone }: { id: string; initial: AgreementTerms; agented: boolean; onDone: () => void }) {
  const router = useRouter();
  const [t, setT] = useState(initial);
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof AgreementTerms>(k: K, v: AgreementTerms[K]) => setT((x) => ({ ...x, [k]: v }));
  const num = (v: string) => Number(v.replace(/\D/g, "") || 0);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await call(`/api/agreements/${id}`, { terms: { ...t, clauses: t.clauses.map((c) => c.trim()).filter(Boolean) } }, "PATCH");
      toast.success("Agreement saved");
      onDone();
      router.refresh();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={save} className="card space-y-8 p-6 sm:p-8">
      <Group title="Parties">
        <Field label="Landlord’s full name">
          <input className="input" value={t.landlordName} onChange={(e) => set("landlordName", e.target.value)} maxLength={80} />
        </Field>
        {!agented && (
          <Field label="Landlord’s phone">
            <input className="input" value={t.landlordPhone} onChange={(e) => set("landlordPhone", e.target.value)} maxLength={20} />
          </Field>
        )}
        <Field label="Tenant’s full name">
          <input className="input" value={t.tenantName} onChange={(e) => set("tenantName", e.target.value)} maxLength={80} />
        </Field>
        <Field label="Tenant’s phone">
          <input className="input" value={t.tenantPhone} onChange={(e) => set("tenantPhone", e.target.value)} maxLength={20} />
        </Field>
      </Group>
      <Group title="Premises">
        <Field label="Full address" wide>
          <input className="input" value={t.propertyAddress} onChange={(e) => set("propertyAddress", e.target.value)} maxLength={300} />
        </Field>
        <Field label="Description" wide>
          <input className="input" value={t.propertyDescription} onChange={(e) => set("propertyDescription", e.target.value)} maxLength={300} />
        </Field>
        <Field label="Number of occupants">
          <input className="input" inputMode="numeric" value={t.occupants ?? ""} onChange={(e) => set("occupants", e.target.value ? num(e.target.value) : null)} />
        </Field>
      </Group>
      <Group title="Money and dates">
        <Field label="Monthly rent (৳)">
          <input className="input" inputMode="numeric" value={t.monthlyRent} onChange={(e) => set("monthlyRent", num(e.target.value))} />
        </Field>
        <Field label="Service charge (৳/month)">
          <input className="input" inputMode="numeric" value={t.serviceCharge} onChange={(e) => set("serviceCharge", num(e.target.value))} />
        </Field>
        <Field label="Security deposit (৳)">
          <input className="input" inputMode="numeric" value={t.securityDeposit} onChange={(e) => set("securityDeposit", num(e.target.value))} />
          {t.monthlyRent > 0 && t.securityDeposit > t.monthlyRent && (
            <span className="hint text-amber-800">
              Above one month’s rent. Section 10 of the Premises Rent Control Act 1991 limits advance rent to one month unless the Rent Controller approves.
            </span>
          )}
        </Field>
        <Field label="Rent due by (day of month)">
          <input className="input" type="number" min={1} max={28} value={t.rentDueDay} onChange={(e) => set("rentDueDay", Number(e.target.value))} />
        </Field>
        <Field label="Start date">
          <input className="input" type="date" value={t.startDate} onChange={(e) => set("startDate", e.target.value)} />
        </Field>
        <Field label="Term (months)">
          <input className="input" type="number" min={1} max={120} value={t.termMonths} onChange={(e) => set("termMonths", Number(e.target.value))} />
        </Field>
        <Field label="Notice period (months)">
          <input className="input" type="number" min={0} max={12} value={t.noticeMonths} onChange={(e) => set("noticeMonths", Number(e.target.value))} />
        </Field>
        <Field label="Utilities" wide>
          <input className="input" value={t.utilities} onChange={(e) => set("utilities", e.target.value)} maxLength={500} />
        </Field>
      </Group>
      <div>
        <h3 className="mb-3 font-semibold text-ink-900">Terms and conditions</h3>
        <ol className="space-y-2">
          {t.clauses.map((c, i) => (
            <li key={i} className="flex gap-2">
              <span className="mt-3 w-5 shrink-0 text-right text-sm text-ink-500">{i + 1}.</span>
              <textarea
                className="input min-h-20 flex-1 text-sm"
                value={c}
                maxLength={1500}
                onChange={(e) => set("clauses", t.clauses.map((x, j) => (j === i ? e.target.value : x)))}
              />
              <button type="button" onClick={() => set("clauses", t.clauses.filter((_, j) => j !== i))} className="mt-2 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-ink-500 hover:bg-red-50 hover:text-red-700" aria-label={`Remove clause ${i + 1}`}>
                <Trash2 className="h-4 w-4" />
              </button>
            </li>
          ))}
        </ol>
        <Button type="button" variant="ghost" size="sm" className="mt-2" onClick={() => set("clauses", [...t.clauses, ""])}>
          <Plus className="h-4 w-4" /> Add clause
        </Button>
      </div>
      <Field label="Special terms (optional)" wide>
        <textarea className="input text-sm" rows={4} maxLength={3000} placeholder="e.g. The landlord will repaint the bedrooms before the start date." value={t.specialTerms} onChange={(e) => set("specialTerms", e.target.value)} />
      </Field>
      <div className="flex gap-2">
        <Button type="submit" disabled={busy}>
          {busy ? "Saving…" : "Save changes"}
        </Button>
        <Button type="button" variant="ghost" onClick={onDone}>
          Discard
        </Button>
      </div>
    </form>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <fieldset>
      <legend className="mb-3 font-semibold text-ink-900">{title}</legend>
      <div className="grid gap-3 sm:grid-cols-2">{children}</div>
    </fieldset>
  );
}

function Field({ label, wide, children }: { label: string; wide?: boolean; children: React.ReactNode }) {
  return (
    <label className={cn("block", wide && "sm:col-span-2")}>
      <span className="label">{label}</span>
      {children}
    </label>
  );
}

/* ---------------- Dialogs ---------------- */

function SignDialog({ id, expectedName, onClose }: { id: string; expectedName: string; onClose: () => void }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [consent, setConsent] = useState(false);
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [devCode, setDevCode] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const sendCode = async () => {
    setBusy(true);
    try {
      const d = await call(`/api/agreements/${id}/sign`, { step: "code" });
      setSent(true);
      setDevCode(d.devCode ?? null);
      toast.success("Code sent to your phone");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const sign = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const d = await call(`/api/agreements/${id}/sign`, { step: "sign", code, fullName: name, consent });
      toast.success(d.status === "executed" ? "Signed by both parties. The agreement is sealed." : "Signed. Waiting for the other party.");
      onClose();
      router.refresh();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title="Sign the agreement" onClose={onClose}>
      <form onSubmit={sign} className="space-y-4">
        <div>
          <label className="label" htmlFor="sig-name">
            Type your full name as it appears in the agreement
          </label>
          <input id="sig-name" className="input font-serif text-lg italic" placeholder={expectedName} value={name} onChange={(e) => setName(e.target.value)} autoFocus />
        </div>
        <label className="flex items-start gap-3 rounded-xl bg-ink-50 p-3 text-sm text-ink-700">
          <input type="checkbox" className="mt-0.5 h-4 w-4 accent-brand-700" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
          I have read the whole agreement. I agree to be bound by it and to sign it electronically.
        </label>
        {!sent ? (
          <Button type="button" className="w-full" onClick={sendCode} disabled={busy || name.trim().length < 2 || !consent}>
            {busy ? "Sending…" : "Send code to my phone"}
          </Button>
        ) : (
          <>
            {devCode && (
              <button type="button" onClick={() => setCode(devCode)} className="w-full rounded-xl border border-dashed border-amber-300 bg-amber-50 px-4 py-3 text-left text-sm text-amber-900">
                <b>Development mode:</b> your code is <span className="font-mono font-semibold tracking-widest">{devCode}</span>. Tap to use it.
              </button>
            )}
            <div>
              <label className="label" htmlFor="sig-code">6-digit code</label>
              <input
                id="sig-code"
                className="input text-center font-mono text-xl tracking-[0.5em]"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
              />
            </div>
            <Button type="submit" size="lg" className="w-full" disabled={busy || code.length !== 6 || !consent}>
              <FileSignature className="h-4 w-4" /> {busy ? "Signing…" : "Sign agreement"}
            </Button>
            <button type="button" onClick={sendCode} disabled={busy} className="w-full text-center text-sm font-semibold text-brand-700">
              Send a new code
            </button>
          </>
        )}
      </form>
    </Modal>
  );
}

function NoteDialog(p: { title: string; label: string; placeholder: string; cta: string; danger?: boolean; busy: boolean; onClose: () => void; onSubmit: (note: string) => void }) {
  const [note, setNote] = useState("");
  return (
    <Modal title={p.title} onClose={p.onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          p.onSubmit(note);
        }}
        className="space-y-4"
      >
        <label className="block">
          <span className="label">{p.label}</span>
          <textarea className="input" rows={4} maxLength={1000} placeholder={p.placeholder} value={note} onChange={(e) => setNote(e.target.value)} />
        </label>
        <Button type="submit" variant={p.danger ? "danger" : "primary"} className="w-full" disabled={p.busy}>
          {p.cta}
        </Button>
      </form>
    </Modal>
  );
}

/* ---------------- Private review ---------------- */

function ReviewBox({ agreementId, role, review }: { agreementId: string; role: "landlord" | "tenant"; review: NonNullable<Props["review"]> }) {
  const router = useRouter();
  const subject = role === "landlord" ? "tenant" : "landlord";
  const criteria = REVIEW_CRITERIA[subject] as Record<string, string>;
  const [rating, setRating] = useState(0);
  const [scores, setScores] = useState<Record<string, number>>({});
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);

  if (review.done) {
    return (
      <div className="card flex gap-3 p-5 text-sm text-ink-600">
        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-brand-700" /> Thanks. Your private review of this {subject} is saved.
      </div>
    );
  }
  if (!review.open) {
    return (
      <div className="card flex gap-3 p-5 text-sm text-ink-600">
        <Lock className="mt-0.5 h-4 w-4 shrink-0 text-ink-500" /> You can review your {subject} once the tenancy starts on {dateLong(review.opensOn)}.
      </div>
    );
  }

  const complete = rating > 0 && Object.keys(criteria).every((k) => scores[k]);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await call("/api/reviews", { agreementId, rating, scores, comment });
      toast.success("Review saved");
      router.refresh();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} id="review" className="card scroll-mt-24 space-y-4 p-5">
      <div>
        <div className="font-semibold text-ink-900">Review your {subject}</div>
        <p className="mt-1 flex items-start gap-1.5 text-xs text-ink-500">
          <EyeOff className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          Private. Your {subject} will never see it or know it came from you. Only {subject === "tenant" ? "owners" : "tenants"} with ToLet Plus who are deciding whether to rent with
          them can read it. You cannot edit it later.
        </p>
      </div>
      <RatingRow label="Overall" value={rating} onChange={setRating} />
      {Object.entries(criteria).map(([k, label]) => (
        <RatingRow key={k} label={label} value={scores[k] ?? 0} onChange={(v) => setScores((s) => ({ ...s, [k]: v }))} />
      ))}
      <textarea className="input text-sm" rows={3} maxLength={1500} placeholder="What should others know? Stick to facts." value={comment} onChange={(e) => setComment(e.target.value)} />
      <Button type="submit" className="w-full" disabled={!complete || busy}>
        Submit private review
      </Button>
    </form>
  );
}

function RatingRow({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-sm text-ink-700">{label}</span>
      <span className="flex" role="radiogroup" aria-label={label}>
        {[1, 2, 3, 4, 5].map((i) => (
          <button key={i} type="button" role="radio" aria-checked={value === i} aria-label={`${i} star${i > 1 ? "s" : ""}`} onClick={() => onChange(i)} className="p-0.5">
            <StarIcon filled={i <= value} />
          </button>
        ))}
      </span>
    </div>
  );
}

function StarIcon({ filled }: { filled: boolean }) {
  return (
    <svg viewBox="0 0 20 20" className={cn("h-5 w-5 transition-colors", filled ? "fill-ink-900" : "fill-ink-200 hover:fill-ink-400")} aria-hidden>
      <path d="M10 1.8l2.47 5.1 5.6.78-4.07 3.93.98 5.57L10 14.53l-4.98 2.65.98-5.57L1.93 7.68l5.6-.78z" />
    </svg>
  );
}

/* ---------------- Choosing the tenant (owner, draft) ---------------- */

function TenantPicker({ id, candidates, hasTenant, tenantName }: { id: string; candidates: Props["candidates"]; hasTenant: boolean; tenantName: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(!hasTenant);
  const [mode, setMode] = useState<"enquiry" | "phone">(candidates.length ? "enquiry" : "phone");
  const [phone, setPhone] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);

  const choose = async (body: unknown) => {
    setBusy(true);
    try {
      await call(`/api/agreements/${id}/tenant`, body);
      toast.success("Tenant added to the agreement");
      setOpen(false);
      router.refresh();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (!open) {
    return (
      <div className="card flex items-center justify-between gap-3 p-5">
        <div className="min-w-0">
          <div className="eyebrow">Tenant</div>
          <div className="mt-1 truncate font-medium text-ink-900">{tenantName}</div>
        </div>
        <Button variant="ghost" size="sm" onClick={() => setOpen(true)}>
          Change
        </Button>
      </div>
    );
  }

  return (
    <div className={cn("card p-5", !hasTenant && "border-ink-900")}>
      <div className="eyebrow">Choose the tenant</div>
      <div className="mt-3 inline-flex rounded-lg bg-ink-100 p-0.5 text-[13px]">
        {(["enquiry", "phone"] as const).map((m) => (
          <button key={m} type="button" onClick={() => setMode(m)} className={cn("rounded-md px-3 py-1.5 font-medium transition", mode === m ? "bg-white text-ink-900 shadow-xs" : "text-ink-500 hover:text-ink-800")}>
            {m === "enquiry" ? `From enquiries (${candidates.length})` : "By phone number"}
          </button>
        ))}
      </div>

      {mode === "enquiry" ? (
        candidates.length === 0 ? (
          <p className="mt-4 text-sm text-ink-500">Nobody has enquired about this home yet. Add the tenant by phone number instead.</p>
        ) : (
          <ul className="-mx-2 mt-3 max-h-80 space-y-0.5 overflow-y-auto">
            {candidates.map((c) => (
              <li key={c.conversationId}>
                <button
                  type="button"
                  disabled={busy || c.selected}
                  onClick={() => choose({ conversationId: c.conversationId })}
                  className={cn("w-full rounded-lg px-2 py-2.5 text-left transition hover:bg-ink-50 disabled:cursor-default", c.selected && "bg-brand-50")}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-sm font-medium text-ink-900">{c.name}</span>
                    {c.selected ? <span className="text-xs font-medium text-brand-700">Chosen</span> : <span className="text-xs text-ink-500">Choose</span>}
                  </div>
                  <div className="mt-0.5 truncate text-xs text-ink-500">{c.detail}</div>
                  <div className="mt-1 flex gap-3 text-xs">
                    <V ok={c.phoneVerified}>Phone</V>
                    <V ok={c.idVerified}>National ID</V>
                  </div>
                </button>
              </li>
            ))}
          </ul>
        )
      ) : (
        <form
          className="mt-4 space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            choose({ phone, name });
          }}
        >
          <label className="block">
            <span className="label">Tenant’s full name</span>
            <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="As on their NID" required minLength={2} maxLength={80} />
          </label>
          <label className="block">
            <span className="label">Tenant’s mobile number</span>
            <input className="input num" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="01XXX-XXXXXX" required />
          </label>
          <p className="text-xs leading-relaxed text-ink-500">They see the agreement when they log in to ToLet Dhaka with this number.</p>
          <Button type="submit" variant="dark" className="w-full" disabled={busy || !normalizePhone(phone) || name.trim().length < 2}>
            Add tenant
          </Button>
        </form>
      )}
    </div>
  );
}

function V({ ok, children }: { ok: boolean; children: React.ReactNode }) {
  return (
    <span className={cn("inline-flex items-center gap-1", ok ? "text-brand-800" : "text-ink-500")}>
      {ok ? <Check className="h-3 w-3" strokeWidth={3} /> : <Minus className="h-3 w-3" />} {children}
    </span>
  );
}
