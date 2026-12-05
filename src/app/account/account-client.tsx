"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { ImagePlus, Lock, X } from "lucide-react";
import { toast } from "sonner";
import { Button, cn } from "@/components/ui";

export function NameForm({ initial }: { initial: string }) {
  const router = useRouter();
  const [name, setName] = useState(initial);
  const [busy, setBusy] = useState(false);
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const res = await fetch("/api/me", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name }) });
    setBusy(false);
    if (!res.ok) return toast.error((await res.json()).error);
    toast.success("Name saved");
    router.refresh();
  };
  return (
    <form onSubmit={save} className="flex flex-col gap-3 sm:flex-row sm:items-end">
      <label className="flex-1">
        <span className="label">Full name</span>
        <input className="input" value={name} minLength={2} maxLength={60} onChange={(e) => setName(e.target.value)} />
      </label>
      <Button type="submit" variant="secondary" disabled={busy || name.trim() === initial || name.trim().length < 2}>
        Save
      </Button>
    </form>
  );
}

async function compress(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1800 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Could not read the photo"))), "image/jpeg", 0.85));
}

type Slot = "front" | "back" | "selfie";
const SLOTS: { k: Slot; label: string; hint: string; optional?: boolean }[] = [
  { k: "front", label: "Front of card", hint: "Photo and NID number visible" },
  { k: "back", label: "Back of card", hint: "Address side" },
  { k: "selfie", label: "Selfie holding the card", hint: "Optional, speeds up review", optional: true },
];

export function IdentityForm({ defaultName }: { defaultName: string }) {
  const router = useRouter();
  const [form, setForm] = useState({ fullName: defaultName, dateOfBirth: "", nid: "" });
  const [docs, setDocs] = useState<Partial<Record<Slot, { id: string; preview: string }>>>({});
  const [uploading, setUploading] = useState<Slot | null>(null);
  const [busy, setBusy] = useState(false);

  const upload = async (slot: Slot, file: File | undefined) => {
    if (!file) return;
    setUploading(slot);
    try {
      const fd = new FormData();
      fd.append("purpose", "identity");
      fd.append("files", new File([await compress(file)], `${slot}.jpg`, { type: "image/jpeg" }));
      const res = await fetch("/api/uploads", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setDocs((d) => ({ ...d, [slot]: { id: data.files[0].id, preview: URL.createObjectURL(file) } }));
    } catch (e) {
      toast.error((e as Error).message || "Upload failed");
    } finally {
      setUploading(null);
    }
  };

  const nidDigits = form.nid.replace(/\D/g, "");
  const ready = form.fullName.trim().length >= 3 && form.dateOfBirth && [10, 13, 17].includes(nidDigits.length) && docs.front && docs.back;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const res = await fetch("/api/me/identity", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...form, documents: (["front", "back", "selfie"] as Slot[]).map((k) => docs[k]?.id).filter(Boolean) }),
    });
    const data = await res.json();
    setBusy(false);
    if (!res.ok) return toast.error(data.error);
    toast.success("Submitted for review");
    router.refresh();
  };

  return (
    <form onSubmit={submit} className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="sm:col-span-2">
          <span className="label">Name as printed on the card</span>
          <input className="input" value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} maxLength={80} required />
        </label>
        <label>
          <span className="label">NID number</span>
          <input className="input num" inputMode="numeric" placeholder="10, 13 or 17 digits" value={form.nid} onChange={(e) => setForm({ ...form, nid: e.target.value.replace(/[^\d ]/g, "").slice(0, 21) })} required />
        </label>
        <label>
          <span className="label">Date of birth</span>
          <input className="input" type="date" value={form.dateOfBirth} max={new Date().toISOString().slice(0, 10)} onChange={(e) => setForm({ ...form, dateOfBirth: e.target.value })} required />
        </label>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        {SLOTS.map((s) => {
          const d = docs[s.k];
          return (
            <div key={s.k}>
              <div className="label">
                {s.label}
                {s.optional && <span className="font-normal text-ink-500"> (optional)</span>}
              </div>
              {d ? (
                <div className="relative aspect-[1.58] overflow-hidden rounded-lg border border-ink-200 bg-ink-100">
                  <img src={d.preview} alt="" className="h-full w-full object-cover" />
                  <button
                    type="button"
                    onClick={() => setDocs((x) => ({ ...x, [s.k]: undefined }))}
                    className="absolute right-1.5 top-1.5 flex h-7 w-7 items-center justify-center rounded-md bg-white/90 text-ink-700 shadow-xs hover:bg-white"
                    aria-label={`Remove ${s.label}`}
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              ) : (
                <label
                  className={cn(
                    "flex aspect-[1.58] cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-ink-300 bg-ink-50 text-center text-xs text-ink-500 transition hover:border-ink-400 hover:bg-white",
                    uploading === s.k && "pointer-events-none opacity-60",
                  )}
                >
                  <ImagePlus className="h-5 w-5 text-ink-500" strokeWidth={1.5} />
                  {uploading === s.k ? "Uploading…" : s.hint}
                  <input type="file" accept="image/jpeg,image/png,image/webp" capture="environment" className="sr-only" onChange={(e) => upload(s.k, e.target.files?.[0])} />
                </label>
              )}
            </div>
          );
        })}
      </div>

      <p className="flex items-start gap-2 text-xs leading-relaxed text-ink-500">
        <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        Your photos are stored privately and seen only by our verification team. Your NID number is encrypted; other people only see that your ID is verified, never the number.
      </p>
      <Button type="submit" disabled={!ready || busy || !!uploading}>
        {busy ? "Submitting…" : "Submit for verification"}
      </Button>
    </form>
  );
}
