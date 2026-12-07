"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { ImagePlus, X } from "lucide-react";
import { toast } from "sonner";
import { AreaPicker } from "@/components/area-picker";
import { FeeEditor } from "@/components/fee-editor";
import { Button } from "@/components/ui";
import { AGENT_RULES } from "@/lib/agent-rules";
import { AGENT_MAX_AREAS, AGENT_TYPES, type AgentType } from "@/lib/constants";
import type { AgentFee } from "@/lib/fees";

type Form = {
  type: AgentType;
  displayName: string;
  tradeLicenceNo: string;
  documents: string[];
  officeAddress: string;
  areas: string[];
  experienceYears: string;
  about: string;
  proposedFee: AgentFee;
};

export function ApplicationForm({ initial, applicationId, maxPercent }: { initial: Form; applicationId: string | null; maxPercent: number }) {
  const router = useRouter();
  const [f, setF] = useState(initial);
  const [accept, setAccept] = useState(false);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const set = (patch: Partial<Form>) => setF((p) => ({ ...p, ...patch }));
  const agency = f.type === "agency";

  const upload = async (file: File | undefined) => {
    if (!file) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("purpose", "identity"); // stored privately
      fd.append("files", file);
      const res = await fetch("/api/uploads", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setF((p) => ({ ...p, documents: [...p.documents, data.files[0].id].slice(0, 5) }));
    } catch (e) {
      toast.error((e as Error).message || "Upload failed");
    } finally {
      setUploading(false);
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!f.areas.length) return toast.error("Choose at least one area.");
    if (!accept) return toast.error("Accept the agent rules to continue.");
    setBusy(true);
    const res = await fetch(applicationId ? `/api/agent-applications/${applicationId}` : "/api/agent-applications", {
      method: applicationId ? "PATCH" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...f, experienceYears: Number(f.experienceYears) || 0, acceptCode: true }),
    });
    const data = await res.json();
    setBusy(false);
    if (!res.ok) return toast.error(data.error);
    toast.success("Application sent for review");
    router.push("/become-agent/status");
    router.refresh();
  };

  return (
    <form onSubmit={submit} className="space-y-8">
      <section className="card space-y-5 p-5 sm:p-6">
        <div>
          <span className="label">You are applying as</span>
          <div className="flex flex-wrap gap-2">
            {(Object.keys(AGENT_TYPES) as AgentType[]).map((k) => (
              <button key={k} type="button" className="chip" data-active={f.type === k} onClick={() => set({ type: k })}>
                {AGENT_TYPES[k]}
              </button>
            ))}
          </div>
        </div>
        <label className="block">
          <span className="label">{agency ? "Agency name" : "Name tenants will see"}</span>
          <input className="input" required minLength={3} maxLength={80} value={f.displayName} onChange={(e) => set({ displayName: e.target.value })} />
        </label>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block">
            <span className="label">Trade licence number{agency ? "" : " (optional)"}</span>
            <input className="input num" required={agency} maxLength={60} value={f.tradeLicenceNo} onChange={(e) => set({ tradeLicenceNo: e.target.value })} />
          </label>
          <label className="block">
            <span className="label">Years of experience</span>
            <input className="input num" inputMode="numeric" value={f.experienceYears} onChange={(e) => set({ experienceYears: e.target.value.replace(/\D/g, "").slice(0, 2) })} />
          </label>
        </div>
        <div>
          <span className="label">Photo of the trade licence{agency ? "" : " (optional)"}</span>
          <div className="flex flex-wrap gap-3">
            {f.documents.map((id, i) => (
              <div key={id} className="relative h-24 w-36 overflow-hidden rounded-lg border border-ink-200 bg-ink-100">
                <img src={`/api/media/${id}`} alt={`Document ${i + 1}`} className="h-full w-full object-cover" />
                <button type="button" aria-label={`Remove document ${i + 1}`} onClick={() => set({ documents: f.documents.filter((d) => d !== id) })} className="absolute right-1 top-1 flex h-7 w-7 items-center justify-center rounded-md bg-white/90">
                  <X className="h-4 w-4" />
                </button>
              </div>
            ))}
            {f.documents.length < 5 && (
              <label className="flex h-24 w-36 cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-ink-300 text-xs text-ink-500 hover:bg-ink-50">
                <ImagePlus className="h-5 w-5" />
                {uploading ? "Uploading…" : "Add photo"}
                <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" disabled={uploading} onChange={(e) => upload(e.target.files?.[0])} />
              </label>
            )}
          </div>
        </div>
        <label className="block">
          <span className="label">Office address{agency ? "" : " (optional)"}</span>
          <input className="input" required={agency} maxLength={200} value={f.officeAddress} onChange={(e) => set({ officeAddress: e.target.value })} />
        </label>
        <label className="block">
          <span className="label">About your work</span>
          <textarea className="input" rows={4} required minLength={30} maxLength={1000} value={f.about} onChange={(e) => set({ about: e.target.value })} placeholder="The neighbourhoods you know, the kinds of homes you handle, how you work with owners." />
        </label>
      </section>

      <section className="card p-5 sm:p-6">
        <h2 className="mb-1 text-[15px] font-semibold text-ink-900">Areas</h2>
        <p className="mb-4 text-sm text-ink-500">You can list homes only in the areas we approve.</p>
        <AreaPicker value={f.areas} onChange={(areas) => set({ areas })} max={AGENT_MAX_AREAS} />
      </section>

      <section className="card p-5 sm:p-6">
        <h2 className="mb-1 text-[15px] font-semibold text-ink-900">Your usual charge</h2>
        <p className="mb-4 text-sm text-ink-500">The starting value for each listing. You can set it per home.</p>
        <FeeEditor value={f.proposedFee} onChange={(proposedFee) => set({ proposedFee })} maxPercent={maxPercent} />
      </section>

      <section className="card p-5 sm:p-6">
        <h2 className="mb-3 text-[15px] font-semibold text-ink-900">Agent rules</h2>
        <ul className="list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-ink-700">
          {AGENT_RULES.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
        <label className="mt-4 flex gap-2.5 text-sm font-medium text-ink-900">
          <input type="checkbox" className="mt-0.5 accent-brand-700" checked={accept} onChange={(e) => setAccept(e.target.checked)} />
          I accept these rules
        </label>
      </section>

      <Button type="submit" variant="dark" size="lg" className="w-full" disabled={busy || uploading}>
        {busy ? "Sending…" : "Send application"}
      </Button>
    </form>
  );
}
