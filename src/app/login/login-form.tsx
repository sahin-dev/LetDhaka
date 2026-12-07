"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ArrowLeft, KeyRound, ShieldCheck, Smartphone } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui";

const DEMOS = [
  { label: "Tenant", phone: "01711000002", hint: "Tanvir, has preferences and a chat" },
  { label: "Owner", phone: "01711000001", hint: "Rahim, owns 4 listings; opens in his owner account" },
  { label: "Agent", phone: "01711000007", hint: "Habib Properties, manages homes for owners" },
  { label: "Admin", phone: "01700000000", hint: "Moderation console" },
];

export function LoginForm({ next, showDemo }: { next: string; showDemo: boolean }) {
  const router = useRouter();
  const [step, setStep] = useState<"phone" | "code" | "name">("phone");
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [devCode, setDevCode] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const codeRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const requestCode = async (e?: React.FormEvent, override?: string) => {
    e?.preventDefault();
    const number = override ?? phone;
    setBusy(true);
    const res = await fetch("/api/auth/otp", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ phone: number }),
    });
    const data = await res.json();
    setBusy(false);
    if (!res.ok) return toast.error(data.error);
    setDevCode(data.devCode ?? null);
    setStep("code");
    setCode("");
    setCooldown(30);
    setTimeout(() => codeRef.current?.focus(), 50);
  };

  const verify = async (e?: React.FormEvent, value = code) => {
    e?.preventDefault();
    if (value.length !== 6) return;
    setBusy(true);
    const res = await fetch("/api/auth/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ phone, code: value }),
    });
    const data = await res.json();
    setBusy(false);
    if (!res.ok) {
      setCode("");
      return toast.error(data.error);
    }
    if (data.needsName) {
      setStep("name");
      return;
    }
    toast.success("Welcome back");
    router.push(next);
    router.refresh();
  };

  const saveName = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const res = await fetch("/api/me", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name }) });
    setBusy(false);
    if (!res.ok) return toast.error((await res.json()).error);
    toast.success(`Welcome, ${name.split(" ")[0]}`);
    router.push(next === "/" ? "/preferences?welcome=1" : next);
    router.refresh();
  };

  return (
    <div className="w-full max-w-md">
      <div className="card p-8">
        <div className="mb-6 flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-50 text-brand-700">
          {step === "phone" ? <Smartphone className="h-6 w-6" /> : step === "code" ? <KeyRound className="h-6 w-6" /> : <ShieldCheck className="h-6 w-6" />}
        </div>

        {step === "phone" && (
          <form onSubmit={requestCode}>
            <h1 className="text-[26px] font-semibold tracking-[-0.02em]">Log in or sign up</h1>
            <p className="mt-1.5 text-[15px] text-ink-500">We’ll text a 6-digit code to your mobile. No password needed.</p>
            <label className="label mt-6" htmlFor="phone">Mobile number</label>
            <div className="flex overflow-hidden rounded-xl border border-ink-200 bg-white shadow-xs focus-within:border-brand-500 focus-within:ring-4 focus-within:ring-brand-500/15">
              <span className="flex items-center gap-1.5 border-r border-ink-200 bg-ink-50 px-3.5 text-[15px] font-medium text-ink-700">🇧🇩 +88</span>
              <input
                id="phone"
                className="h-12 flex-1 bg-transparent px-3.5 text-[17px] tracking-wide outline-none"
                inputMode="tel"
                autoComplete="tel"
                placeholder="01712-345678"
                value={phone}
                onChange={(e) => setPhone(e.target.value.replace(/[^\d-+\s]/g, ""))}
                autoFocus
                required
              />
            </div>
            <Button type="submit" size="lg" className="mt-5 w-full" disabled={busy || phone.replace(/\D/g, "").length < 10}>
              {busy ? "Sending code…" : "Send code"}
            </Button>
            <p className="mt-4 text-center text-xs text-ink-500">By continuing you agree to the{" "}
              <Link href="/terms" target="_blank" className="underline underline-offset-2 hover:text-ink-900">terms of use</Link> and{" "}
              <Link href="/privacy" target="_blank" className="underline underline-offset-2 hover:text-ink-900">privacy policy</Link>.</p>
          </form>
        )}

        {step === "code" && (
          <form onSubmit={verify}>
            <button type="button" onClick={() => setStep("phone")} className="mb-3 inline-flex items-center gap-1 text-sm font-medium text-ink-500 hover:text-ink-900">
              <ArrowLeft className="h-4 w-4" /> Change number
            </button>
            <h1 className="text-[26px] font-semibold tracking-[-0.02em]">Enter the code</h1>
            <p className="mt-1.5 text-[15px] text-ink-500">Sent by SMS to {phone}. It expires in 5 minutes.</p>
            {devCode && (
              <button
                type="button"
                onClick={() => {
                  setCode(devCode);
                  verify(undefined, devCode);
                }}
                className="mt-4 w-full rounded-xl border border-dashed border-amber-300 bg-amber-50 px-4 py-3 text-left text-sm text-amber-900"
              >
                <span className="font-semibold">Development mode:</span> no SMS gateway is configured. Your code is{" "}
                <span className="font-mono font-semibold tracking-widest">{devCode}</span>. Tap to use it.
              </button>
            )}
            <input
              ref={codeRef}
              className="mt-5 h-14 w-full rounded-xl border border-ink-200 bg-white text-center font-mono text-2xl tracking-[0.6em] shadow-xs outline-none focus:border-brand-500 focus:ring-4 focus:ring-brand-500/15"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              value={code}
              onChange={(e) => {
                const v = e.target.value.replace(/\D/g, "").slice(0, 6);
                setCode(v);
                if (v.length === 6) verify(undefined, v);
              }}
              aria-label="6-digit code"
            />
            <Button type="submit" size="lg" className="mt-5 w-full" disabled={busy || code.length !== 6}>
              {busy ? "Checking…" : "Verify and continue"}
            </Button>
            <button type="button" disabled={cooldown > 0 || busy} onClick={() => requestCode()} className="mt-4 w-full text-center text-sm font-semibold text-brand-700 disabled:text-ink-500">
              {cooldown > 0 ? `Resend code in ${cooldown}s` : "Resend code"}
            </button>
          </form>
        )}

        {step === "name" && (
          <form onSubmit={saveName}>
            <h1 className="text-[26px] font-semibold tracking-[-0.02em]">What should we call you?</h1>
            <p className="mt-1.5 text-[15px] text-ink-500">Owners and tenants see this name when you message them.</p>
            <label className="label mt-6" htmlFor="name">Full name</label>
            <input id="name" className="input" value={name} onChange={(e) => setName(e.target.value)} minLength={2} maxLength={60} required autoFocus />
            <Button type="submit" size="lg" className="mt-5 w-full" disabled={busy || name.trim().length < 2}>
              Continue
            </Button>
          </form>
        )}
      </div>

      {showDemo && step === "phone" && (
        <div className="mt-4 rounded-2xl border border-ink-200 bg-white/60 p-4">
          <div className="text-xs font-semibold uppercase tracking-wide text-ink-500">Demo accounts (development only)</div>
          <div className="mt-3 grid grid-cols-3 gap-2">
            {DEMOS.map((d) => (
              <button
                key={d.phone}
                onClick={() => {
                  setPhone(d.phone);
                  requestCode(undefined, d.phone);
                }}
                className="rounded-xl border border-ink-200 bg-white p-3 text-left transition hover:border-brand-400 hover:shadow-card"
                title={d.hint}
              >
                <div className="text-sm font-semibold text-ink-900">{d.label}</div>
                <div className="mt-0.5 text-[11px] text-ink-500">{d.phone}</div>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
