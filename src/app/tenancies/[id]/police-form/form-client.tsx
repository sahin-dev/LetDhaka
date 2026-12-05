"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button, cn } from "@/components/ui";
import { MARITAL_STATUS, type MaritalStatus } from "@/lib/constants";
import type { PoliceForm } from "@/lib/police-form";

async function send(url: string, method: string, body: unknown) {
  const res = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Something went wrong. Please try again.");
  return data;
}

type Person = NonNullable<PoliceForm["houseHelp"]>;
const blankPerson = (): Person => ({ name: "", nid: "", phone: "", permanentAddress: "" });

export function PoliceFormEditor({ tenancyId, initial }: { tenancyId: string; initial: PoliceForm }) {
  const router = useRouter();
  const [f, setF] = useState<PoliceForm>(initial);
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof PoliceForm>(k: K, v: PoliceForm[K]) => setF((s) => ({ ...s, [k]: v }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await send(`/api/tenancies/${tenancyId}/police-form`, "PUT", f);
      toast.success("Form sent to your owner", { description: "They print it and hand it to the thana." });
      router.push(`/tenancies/${tenancyId}/police-form`);
      router.refresh();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const members = f.members;
  const setMember = (i: number, patch: Partial<PoliceForm["members"][number]>) =>
    set(
      "members",
      members.map((m, j) => (j === i ? { ...m, ...patch } : m)),
    );

  return (
    <form onSubmit={submit} className="space-y-10">
      <Section title="About you" bn="ভাড়াটিয়ার তথ্য">
        <Grid>
          <Text label="Full name, as on your NID" value={f.fullName} onChange={(v) => set("fullName", v)} required />
          <Text label="Father’s name" value={f.fatherName} onChange={(v) => set("fatherName", v)} required />
          <Text label="Mother’s name" value={f.motherName} onChange={(v) => set("motherName", v)} />
          <label className="block">
            <span className="label">Date of birth</span>
            <input className="input" type="date" value={f.dateOfBirth} onChange={(e) => set("dateOfBirth", e.target.value)} required />
          </label>
          <label className="block">
            <span className="label">Marital status</span>
            <select className="input" value={f.maritalStatus} onChange={(e) => set("maritalStatus", e.target.value as MaritalStatus)}>
              {(Object.keys(MARITAL_STATUS) as MaritalStatus[]).map((k) => (
                <option key={k} value={k}>
                  {MARITAL_STATUS[k]}
                </option>
              ))}
            </select>
          </label>
          <Text label="Email" value={f.email} onChange={(v) => set("email", v)} type="email" />
          <Text label="Occupation" value={f.occupation} onChange={(v) => set("occupation", v)} required placeholder="e.g. Software engineer" />
          <Text label="Workplace or institution, with address" value={f.workplace} onChange={(v) => set("workplace", v)} placeholder="e.g. ABC Ltd, Mohakhali DOHS" />
          <Text label="NID number" value={f.nid} onChange={(v) => set("nid", v.replace(/\D/g, ""))} mono hint="10, 13 or 17 digits" />
          <Text label="Passport number" value={f.passportNo} onChange={(v) => set("passportNo", v.toUpperCase())} mono hint="Only if you have no NID" />
        </Grid>
        <Area label="Permanent address (village, post office, upazila, district)" value={f.permanentAddress} onChange={(v) => set("permanentAddress", v)} required />
      </Section>

      <Section title="Emergency contact" bn="জরুরি যোগাযোগ">
        <Grid>
          <Text label="Name" value={f.emergency.name} onChange={(v) => set("emergency", { ...f.emergency, name: v })} required />
          <Text label="Relation" value={f.emergency.relation} onChange={(v) => set("emergency", { ...f.emergency, relation: v })} placeholder="e.g. Brother" />
          <Text label="Mobile" value={f.emergency.phone} onChange={(v) => set("emergency", { ...f.emergency, phone: v })} required inputMode="tel" />
          <Text label="Address" value={f.emergency.address} onChange={(v) => set("emergency", { ...f.emergency, address: v })} />
        </Grid>
      </Section>

      <Section title="People living with you" bn="পরিবারের সদস্য / সঙ্গে বসবাসকারী" hint="Everyone who will live in the home besides you.">
        <div className="space-y-3">
          {members.map((m, i) => (
            <div key={i} className="grid gap-3 rounded-lg border border-ink-200 p-3 sm:grid-cols-[1.4fr_70px_1fr_1fr_1fr_auto] sm:items-end">
              <Text label="Name" value={m.name} onChange={(v) => setMember(i, { name: v })} required />
              <label className="block">
                <span className="label">Age</span>
                <input
                  className="input num"
                  inputMode="numeric"
                  value={m.age ?? ""}
                  onChange={(e) => setMember(i, { age: e.target.value ? Math.min(120, Number(e.target.value.replace(/\D/g, ""))) : null })}
                />
              </label>
              <Text label="Relation" value={m.relation} onChange={(v) => setMember(i, { relation: v })} placeholder="e.g. Wife" />
              <Text label="Occupation" value={m.occupation} onChange={(v) => setMember(i, { occupation: v })} />
              <Text label="Mobile" value={m.phone} onChange={(v) => setMember(i, { phone: v })} inputMode="tel" />
              <Button type="button" variant="ghost" size="icon" aria-label={`Remove ${m.name || "this person"}`} onClick={() => set("members", members.filter((_, j) => j !== i))}>
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
          ))}
          {members.length < 15 && (
            <Button type="button" variant="secondary" size="sm" onClick={() => set("members", [...members, { name: "", age: null, relation: "", occupation: "", phone: "" }])}>
              <Plus className="h-4 w-4" /> Add a person
            </Button>
          )}
        </div>
      </Section>

      <OptionalPerson title="House help" bn="গৃহকর্মী" value={f.houseHelp} onChange={(v) => set("houseHelp", v)} />
      <OptionalPerson title="Driver" bn="ড্রাইভার" value={f.driver} onChange={(v) => set("driver", v)} />

      <Section title="Previous home" bn="পূর্ববর্তী বাসা">
        <Grid>
          <Text label="Previous landlord’s name" value={f.previousLandlord.name} onChange={(v) => set("previousLandlord", { ...f.previousLandlord, name: v })} />
          <Text label="Their mobile" value={f.previousLandlord.phone} onChange={(v) => set("previousLandlord", { ...f.previousLandlord, phone: v })} inputMode="tel" />
        </Grid>
        <Area label="Previous address" value={f.previousLandlord.address} onChange={(v) => set("previousLandlord", { ...f.previousLandlord, address: v })} />
        <Text label="Why you moved" value={f.leavingReason} onChange={(v) => set("leavingReason", v)} placeholder="e.g. Closer to work" />
      </Section>

      <div className="sticky bottom-0 -mx-4 flex flex-col gap-3 border-t border-ink-200 bg-ink-50/95 px-4 py-4 backdrop-blur sm:flex-row sm:items-center sm:justify-between">
        <p className="text-[13px] text-ink-600">Only you and your owner can open this form. It is stored encrypted.</p>
        <Button type="submit" disabled={busy}>
          {busy ? "Sending…" : "Send to owner"}
        </Button>
      </div>
    </form>
  );
}

function OptionalPerson({ title, bn, value, onChange }: { title: string; bn: string; value: Person | null; onChange: (v: Person | null) => void }) {
  return (
    <Section title={title} bn={bn}>
      <label className="flex items-center gap-2.5 text-sm text-ink-800">
        <input type="checkbox" className="h-4 w-4 accent-brand-700" checked={!!value} onChange={(e) => onChange(e.target.checked ? blankPerson() : null)} />
        I have a {title.toLowerCase()} who will {title === "Driver" ? "work for" : "live or work in"} the household
      </label>
      {value && (
        <Grid>
          <Text label="Name" value={value.name} onChange={(v) => onChange({ ...value, name: v })} required />
          <Text label="NID number" value={value.nid} onChange={(v) => onChange({ ...value, nid: v.replace(/\D/g, "") })} mono />
          <Text label="Mobile" value={value.phone} onChange={(v) => onChange({ ...value, phone: v })} inputMode="tel" />
          <Text label="Permanent address" value={value.permanentAddress} onChange={(v) => onChange({ ...value, permanentAddress: v })} />
        </Grid>
      )}
    </Section>
  );
}

function Section({ title, bn, hint, children }: { title: string; bn: string; hint?: string; children: React.ReactNode }) {
  return (
    <fieldset className="space-y-4">
      <legend className="mb-1 w-full border-b border-ink-200 pb-2">
        <span className="text-[15px] font-semibold text-ink-900">{title}</span>
        <span className="ml-2 font-bangla text-sm text-ink-500">{bn}</span>
        {hint && <span className="mt-0.5 block text-[13px] font-normal text-ink-500">{hint}</span>}
      </legend>
      {children}
    </fieldset>
  );
}

const Grid = ({ children }: { children: React.ReactNode }) => <div className="grid gap-4 sm:grid-cols-2">{children}</div>;

function Text({
  label,
  value,
  onChange,
  required,
  placeholder,
  hint,
  mono,
  type = "text",
  inputMode,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  required?: boolean;
  placeholder?: string;
  hint?: string;
  mono?: boolean;
  type?: string;
  inputMode?: "tel" | "numeric";
}) {
  return (
    <label className="block">
      <span className="label">
        {label}
        {required && <span className="text-red-700"> *</span>}
      </span>
      <input className={cn("input", mono && "font-mono")} type={type} inputMode={inputMode} value={value} onChange={(e) => onChange(e.target.value)} required={required} placeholder={placeholder} />
      {hint && <span className="hint">{hint}</span>}
    </label>
  );
}

function Area({ label, value, onChange, required }: { label: string; value: string; onChange: (v: string) => void; required?: boolean }) {
  return (
    <label className="block">
      <span className="label">
        {label}
        {required && <span className="text-red-700"> *</span>}
      </span>
      <textarea className="input h-20 py-2.5" value={value} onChange={(e) => onChange(e.target.value)} required={required} maxLength={300} />
    </label>
  );
}

export function FiledForm({ tenancyId, today, thana }: { tenancyId: string; today: string; thana: string }) {
  const router = useRouter();
  const [f, setF] = useState({ thana, filedOn: today });
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="flex flex-col gap-3 sm:flex-row sm:items-end"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        try {
          await send(`/api/tenancies/${tenancyId}/police-form`, "PATCH", f);
          toast.success("Filing recorded", { description: "Your tenant has been told." });
          router.refresh();
        } catch (err) {
          toast.error((err as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <label className="block flex-1">
        <span className="label">Thana (police station)</span>
        <input className="input" value={f.thana} onChange={(e) => setF({ ...f, thana: e.target.value })} placeholder="e.g. Gulshan" required />
      </label>
      <label className="block">
        <span className="label">Filed on</span>
        <input className="input" type="date" max={today} value={f.filedOn} onChange={(e) => setF({ ...f, filedOn: e.target.value })} required />
      </label>
      <Button type="submit" disabled={busy}>
        I’ve filed it
      </Button>
    </form>
  );
}
