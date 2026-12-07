"use client";

import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Modal } from "./modal";
import { Button } from "./ui";

export type ActionSpec = {
  url: string;
  method?: "POST" | "PATCH" | "DELETE";
  body?: Record<string, unknown>;
  /** Toast shown when it works. */
  done: string;
  /** Where to go afterwards; the page is refreshed either way. */
  redirect?: string;
};

type Props = ActionSpec & {
  children: ReactNode;
  variant?: "primary" | "secondary" | "dark" | "ghost";
  size?: "sm" | "md" | "lg";
  className?: string;
  disabled?: boolean;
  /** Opens a dialog first, explaining what will happen. */
  confirm?: { title: string; text: ReactNode; action?: string };
  /** A note collected in the dialog and sent as `field`. */
  note?: { field: string; label: string; required?: boolean; placeholder?: string };
  /** A tick box in the dialog, sent as `field`. */
  check?: { field: string; label: string };
};

/** One button that calls one endpoint, with an optional confirmation and note. */
export function ActionButton({ url, method = "POST", body, done, redirect, children, variant = "secondary", size = "sm", className, disabled, confirm, note, check }: Props) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [ticked, setTicked] = useState(false);
  const asks = !!(confirm || note || check);

  const run = async () => {
    setBusy(true);
    try {
      const payload = { ...body, ...(note ? { [note.field]: text.trim() } : {}), ...(check ? { [check.field]: ticked } : {}) };
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        ...(method === "DELETE" ? {} : { body: JSON.stringify(payload) }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return void toast.error(data.error || "That did not work. Try again.");
      toast.success(done);
      setOpen(false);
      setText("");
      if (redirect) router.push(redirect);
      router.refresh();
    } catch {
      toast.error("Could not reach the server. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Button type="button" variant={variant} size={size} className={className} disabled={busy || disabled} onClick={() => (asks ? setOpen(true) : run())}>
        {children}
      </Button>
      {open && (
        <Modal title={confirm?.title ?? "Please confirm"} onClose={() => setOpen(false)}>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              run();
            }}
          >
            {confirm && <div className="text-sm leading-relaxed text-ink-600">{confirm.text}</div>}
            {note && (
              <label className="block">
                <span className="label">{note.label}</span>
                <textarea className="input" rows={3} maxLength={500} required={note.required} placeholder={note.placeholder} value={text} onChange={(e) => setText(e.target.value)} />
              </label>
            )}
            {check && (
              <label className="flex gap-2.5 text-sm text-ink-700">
                <input type="checkbox" className="mt-0.5 accent-brand-700" checked={ticked} onChange={(e) => setTicked(e.target.checked)} />
                {check.label}
              </label>
            )}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="dark" disabled={busy}>
                {busy ? "Working…" : (confirm?.action ?? "Confirm")}
              </Button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}
