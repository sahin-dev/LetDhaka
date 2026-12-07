"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  BedDouble,
  Building,
  Building2,
  Check,
  ChevronLeft,
  ChevronRight,
  Home,
  ImagePlus,
  Loader2,
  LocateFixed,
  Minus,
  Plus,
  Star,
  Store,
  Trash2,
  Users,
  Wand2,
} from "lucide-react";
import { toast } from "sonner";
import { AreaCombobox } from "@/components/area-combobox";
import { FacilityIcon } from "@/components/facility-icon";
import { FeeEditor } from "@/components/fee-editor";
import { ListingCard } from "@/components/listing-card";
import { PinPicker } from "@/components/map";
import { Button, cn } from "@/components/ui";
import { getArea } from "@/lib/areas";
import {
  ELECTRICITY,
  ELIGIBILITY,
  ELIGIBILITY_KEYS,
  FACILITIES,
  FACILITY_KEYS,
  FURNISHING,
  GAS,
  UNIT_TYPES,
  type Eligibility,
  type Facility,
  type Furnishing,
  type UnitType,
} from "@/lib/constants";
import { DEFAULT_FEE, feeProblem, type AgentFee } from "@/lib/fees";
import { formatBDT } from "@/lib/format";
import type { ListingDTO } from "@/lib/listings";

export type WizardState = {
  type: UnitType;
  area: string | null;
  buildingName: string;
  landmark: string;
  houseNo: string;
  road: string;
  block: string;
  lat: number;
  lng: number;
  pinMoved: boolean;
  bedrooms: number;
  bathrooms: number;
  balconies: number;
  sizeSqft: string;
  floor: string;
  totalFloors: string;
  furnishing: Furnishing;
  rent: string;
  serviceCharge: string;
  utilityEstimate: string;
  advanceMonths: number;
  gas: keyof typeof GAS;
  electricity: keyof typeof ELECTRICITY;
  negotiable: boolean;
  availableFrom: string; // YYYY-MM
  minStayMonths: number;
  eligibility: Eligibility[];
  petsAllowed: boolean;
  facilities: Facility[];
  title: string;
  description: string;
  images: { url: string; hash: string }[];
  allowCall: boolean;
  callFrom: string;
  callTo: string;
  /** Agent listings only. */
  agentFee?: AgentFee;
  ownerName?: string;
  ownerPhone?: string;
};

/** Present when an agent lists a home for its owner. */
export type AgentContext = { areas: string[]; maxPercent: number; defaultFee: AgentFee | null };

const nextMonth = () => {
  const d = new Date();
  d.setMonth(d.getMonth() + 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
};

export const emptyWizard = (): WizardState => ({
  type: "family_flat",
  area: null,
  buildingName: "",
  landmark: "",
  houseNo: "",
  road: "",
  block: "",
  lat: 23.7808,
  lng: 90.4026,
  pinMoved: false,
  bedrooms: 3,
  bathrooms: 2,
  balconies: 1,
  sizeSqft: "",
  floor: "",
  totalFloors: "",
  furnishing: "unfurnished",
  rent: "",
  serviceCharge: "",
  utilityEstimate: "",
  advanceMonths: 2,
  gas: "line",
  electricity: "prepaid",
  negotiable: false,
  availableFrom: nextMonth(),
  minStayMonths: 12,
  eligibility: ["family"],
  petsAllowed: false,
  facilities: [],
  title: "",
  description: "",
  images: [],
  allowCall: true,
  callFrom: "10:00",
  callTo: "20:00",
});

const STEPS = ["Type & location", "Home details", "Rent & costs", "Who can rent", "Facilities & description", "Photos & contact"];
const OWNER_PHONE = /^(\+?88)?01[3-9]\d{8}$/;

const TYPE_TILES: { k: UnitType; icon: React.ComponentType<{ className?: string }>; hint: string }[] = [
  { k: "family_flat", icon: Home, hint: "Whole flat for a family" },
  { k: "bachelor_flat", icon: Building2, hint: "Whole flat for singles" },
  { k: "sublet", icon: BedDouble, hint: "A room in your flat" },
  { k: "seat", icon: Users, hint: "Shared room / mess" },
  { k: "hostel", icon: Building, hint: "Hostel room" },
  { k: "office", icon: Building2, hint: "Commercial floor" },
  { k: "shop", icon: Store, hint: "Shop / showroom" },
];

const n = (s: string) => (s.trim() === "" ? 0 : Number(s.replace(/[^\d]/g, "")));
const numOrNull = (s: string) => (s.trim() === "" ? null : Number(s.replace(/[^\d]/g, "")));

async function compressImage(file: File): Promise<Blob> {
  if (file.size < 350_000 && file.type === "image/jpeg") return file;
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Compression failed"))), "image/jpeg", 0.82));
}

function suggestTitle(s: WizardState) {
  const area = getArea(s.area)?.name ?? "Dhaka";
  switch (s.type) {
    case "family_flat":
      return `${s.bedrooms}-bed family flat${s.sizeSqft ? `, ${s.sizeSqft} sqft,` : ""} in ${area}`;
    case "bachelor_flat":
      return `${s.bedrooms}-room bachelor flat in ${area}`;
    case "sublet":
      return `${FURNISHING[s.furnishing]} sublet room in ${area}`;
    case "seat":
      return `Seat available in a shared room, ${area}`;
    case "hostel":
      return `Hostel room in ${area}`;
    case "office":
      return `${s.sizeSqft ? `${s.sizeSqft} sqft ` : ""}office space in ${area}`;
    case "shop":
      return `Road-facing shop in ${area}`;
  }
}

export function ListingWizard({ mode, listingId, initial, agent }: { mode: "create" | "edit"; listingId?: string; initial?: WizardState; agent?: AgentContext }) {
  const router = useRouter();
  const DRAFT_KEY = agent ? "tolet:agent-listing-draft" : "tolet:listing-draft";
  const home = agent ? "/agent/listings" : "/dashboard";
  const [s, setS] = useState<WizardState>(initial ?? { ...emptyWizard(), ...(agent ? { agentFee: agent.defaultFee ?? DEFAULT_FEE, ownerName: "", ownerPhone: "" } : {}) });
  const fee = s.agentFee ?? agent?.defaultFee ?? DEFAULT_FEE;
  const [step, setStep] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [uploading, setUploading] = useState(0);
  const [restorable, setRestorable] = useState<WizardState | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const topRef = useRef<HTMLDivElement>(null);

  const set = useCallback(<K extends keyof WizardState>(k: K, v: WizardState[K]) => setS((p) => ({ ...p, [k]: v })), []);
  const toggleIn = <K extends "eligibility" | "facilities">(k: K, v: WizardState[K][number]) =>
    setS((p) => {
      const arr = p[k] as string[];
      return { ...p, [k]: arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v] };
    });

  // Draft autosave (create mode only).
  useEffect(() => {
    if (mode !== "create") return;
    const t = setTimeout(() => {
      try {
        const d = JSON.parse(localStorage.getItem(DRAFT_KEY) ?? "null") as WizardState | null;
        if (d && (d.area || d.rent || d.images.length)) setRestorable(d);
      } catch {}
    }, 0);
    return () => clearTimeout(t);
  }, [mode, DRAFT_KEY]);
  useEffect(() => {
    if (mode !== "create" || restorable) return;
    const t = setTimeout(() => localStorage.setItem(DRAFT_KEY, JSON.stringify(s)), 500);
    return () => clearTimeout(t);
  }, [s, mode, restorable, DRAFT_KEY]);

  const total = n(s.rent) + n(s.serviceCharge) + n(s.utilityEstimate);
  const isResidentialRoom = ["seat", "hostel", "sublet"].includes(s.type);
  const isCommercial = ["office", "shop"].includes(s.type);

  const errors = useMemo(() => {
    const e: string[] = [];
    if (step === 0) {
      if (!s.area) e.push("Choose the area");
      else if (agent && !agent.areas.includes(s.area)) e.push("Choose one of your approved areas");
      if (agent && mode === "create") {
        if ((s.ownerName ?? "").trim().length < 2) e.push("Enter the owner’s name");
        if (!OWNER_PHONE.test((s.ownerPhone ?? "").replace(/[\s-]/g, ""))) e.push("Enter the owner’s mobile number, e.g. 017XXXXXXXX");
      }
    }
    if (step === 1) {
      if (s.floor && s.totalFloors && n(s.floor) > n(s.totalFloors)) e.push("Floor cannot be higher than total floors");
    }
    if (step === 2) {
      if (n(s.rent) < 1000) e.push("Enter the monthly rent (at least ৳1,000)");
      const problem = agent ? feeProblem(fee, n(s.rent), agent.maxPercent) : null;
      if (problem) e.push(problem);
    }
    if (step === 4) {
      if (s.title.trim().length < 10) e.push("Write a title of at least 10 characters");
    }
    if (step === 5) {
      if (s.images.length < 3) e.push("Add at least 3 photos");
    }
    return e;
  }, [s, step, agent, fee, mode]);

  const go = (d: number) => {
    if (d > 0 && errors.length) {
      toast.error(errors[0]);
      return;
    }
    if (d > 0 && step === 3 && !s.title) set("title", suggestTitle(s));
    setStep((x) => Math.max(0, Math.min(STEPS.length - 1, x + d)));
    topRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const onFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    const list = Array.from(files).slice(0, 20 - s.images.length);
    if (!list.length) return toast.error("You can add up to 20 photos.");
    setUploading(list.length);
    try {
      const form = new FormData();
      for (const f of list) {
        const blob = await compressImage(f);
        form.append("files", new File([blob], f.name.replace(/\.\w+$/, ".jpg"), { type: "image/jpeg" }));
      }
      const res = await fetch("/api/uploads", { method: "POST", body: form });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setS((p) => ({ ...p, images: [...p.images, ...data.files] }));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setUploading(0);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const moveImage = (i: number, d: number) =>
    setS((p) => {
      const imgs = [...p.images];
      const j = i + d;
      if (j < 0 || j >= imgs.length) return p;
      [imgs[i], imgs[j]] = [imgs[j], imgs[i]];
      return { ...p, images: imgs };
    });

  const submit = async () => {
    if (errors.length) return toast.error(errors[0]);
    setSubmitting(true);
    const body = {
      title: s.title.trim(),
      description: s.description.trim(),
      type: s.type,
      area: s.area,
      buildingName: s.buildingName,
      landmark: s.landmark,
      houseNo: s.houseNo,
      road: s.road,
      block: s.block,
      lat: s.lat,
      lng: s.lng,
      bedrooms: isCommercial ? 0 : s.bedrooms,
      bathrooms: s.bathrooms,
      balconies: s.balconies,
      sizeSqft: numOrNull(s.sizeSqft),
      floor: numOrNull(s.floor),
      totalFloors: numOrNull(s.totalFloors),
      furnishing: s.furnishing,
      rent: n(s.rent),
      advanceMonths: s.advanceMonths,
      serviceCharge: n(s.serviceCharge),
      utilityEstimate: n(s.utilityEstimate),
      gas: s.gas,
      electricity: s.electricity,
      negotiable: s.negotiable,
      availableFrom: `${s.availableFrom}-01`,
      minStayMonths: s.minStayMonths,
      eligibility: s.eligibility,
      petsAllowed: s.petsAllowed,
      facilities: s.facilities,
      images: s.images,
      allowCall: s.allowCall,
      callFrom: s.callFrom,
      callTo: s.callTo,
      ...(agent ? { agentFee: fee } : {}),
      ...(agent && mode === "create" ? { ownerName: (s.ownerName ?? "").trim(), ownerPhone: (s.ownerPhone ?? "").replace(/[\s-]/g, "") } : {}),
    };
    const res = await fetch(mode === "create" ? "/api/listings" : `/api/listings/${listingId}`, {
      method: mode === "create" ? "POST" : "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await res.json();
    setSubmitting(false);
    if (!res.ok) return toast.error(data.error);
    if (mode === "create") localStorage.removeItem(DRAFT_KEY);
    if (data.status === "awaiting_owner") {
      const asked = mode === "create" || data.ownerAsked;
      toast.success(asked ? "Sent to the owner to confirm" : "Changes saved", { description: "The listing goes live only after the owner agrees." });
      router.push(home);
    } else if (data.status === "live") {
      toast.success(mode === "create" ? "Your To-Let is live!" : "Changes saved", { description: "Tenants can now find it in search." });
      router.push(`/listings/${data.id}`);
    } else if (data.status === "pending") {
      toast.success("Submitted for review", { description: "A moderator will check it, usually within 4 working hours." });
      router.push(home);
    } else {
      toast.success("Changes saved");
      router.push(home);
    }
    router.refresh();
  };

  const preview: ListingDTO = {
    id: "preview",
    status: "live",
    title: s.title || suggestTitle(s),
    description: s.description,
    type: s.type,
    area: s.area ?? "",
    areaName: getArea(s.area)?.name ?? "Your area",
    areaNameBn: getArea(s.area)?.nameBn ?? "",
    buildingName: s.buildingName,
    landmark: s.landmark,
    road: s.road,
    block: s.block,
    lat: s.lat,
    lng: s.lng,
    exactLocation: true,
    bedrooms: isCommercial ? 0 : s.bedrooms,
    bathrooms: s.bathrooms,
    balconies: s.balconies,
    sizeSqft: numOrNull(s.sizeSqft),
    floor: numOrNull(s.floor),
    totalFloors: numOrNull(s.totalFloors),
    furnishing: s.furnishing,
    rent: n(s.rent),
    advanceMonths: s.advanceMonths,
    serviceCharge: n(s.serviceCharge),
    utilityEstimate: n(s.utilityEstimate),
    gas: s.gas,
    electricity: s.electricity,
    negotiable: s.negotiable,
    totalMonthlyCost: total,
    availableFrom: `${s.availableFrom}-01`,
    minStayMonths: s.minStayMonths,
    eligibility: s.eligibility,
    petsAllowed: s.petsAllowed,
    facilities: s.facilities,
    images: s.images.length ? s.images.map((i) => i.url) : [],
    allowCall: s.allowCall,
    callFrom: s.callFrom,
    callTo: s.callTo,
    isAgent: !!agent,
    agentFee: agent ? fee : null,
    stats: { views: 0, saves: 0, leads: 0 },
    qualityScore: 0,
    publishedAt: new Date().toISOString(),
    expiresAt: null,
    createdAt: new Date().toISOString(),
  };

  return (
    <div ref={topRef} className="scroll-mt-24">
      {restorable && (
        <div className="mb-6 flex flex-col gap-3 rounded-2xl border border-brand-200 bg-brand-50 p-4 sm:flex-row sm:items-center">
          <p className="flex-1 text-[15px] text-brand-900">You have an unfinished listing draft. Continue where you left off?</p>
          <div className="flex gap-2">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                localStorage.removeItem(DRAFT_KEY);
                setRestorable(null);
              }}
            >
              Start fresh
            </Button>
            <Button
              size="sm"
              onClick={() => {
                setS(restorable);
                setRestorable(null);
              }}
            >
              Continue draft
            </Button>
          </div>
        </div>
      )}

      {/* Progress */}
      <div className="mb-6">
        <div className="flex items-center justify-between text-sm">
          <span className="font-semibold text-ink-900">
            Step {step + 1} of {STEPS.length}: {STEPS[step]}
          </span>
          <span className="text-ink-500">{mode === "create" ? "Draft saves automatically" : "Editing listing"}</span>
        </div>
        <div className="mt-1 grid grid-cols-6 gap-1.5">
          {STEPS.map((label, i) => (
            <button
              key={label}
              type="button"
              onClick={() => i < step && setStep(i)}
              disabled={i >= step}
              className={cn("group flex h-6 items-center", i < step ? "cursor-pointer" : "cursor-default")}
              aria-label={`Step ${i + 1}: ${label}`}
              aria-current={i === step ? "step" : undefined}
            >
              <span className={cn("h-1.5 w-full rounded-full transition", i <= step ? "bg-brand-600" : "bg-ink-200", i < step && "group-hover:bg-brand-700")} />
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="card p-6 sm:p-8">
          {/* Step 1 */}
          {step === 0 && (
            <div className="space-y-7">
              <Field label="What are you renting out?">
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                  {TYPE_TILES.map((t) => (
                    <button
                      key={t.k}
                      type="button"
                      onClick={() => {
                        set("type", t.k);
                        if (t.k === "bachelor_flat") set("eligibility", ["bachelor_male", "student"]);
                        if (t.k === "family_flat") set("eligibility", ["family"]);
                        if (t.k === "office" || t.k === "shop") set("eligibility", []);
                      }}
                      className={cn(
                        "flex flex-col items-start gap-2 rounded-2xl border p-4 text-left transition",
                        s.type === t.k ? "border-brand-600 bg-brand-50 ring-1 ring-brand-600" : "border-ink-200 hover:border-ink-300 hover:bg-ink-50",
                      )}
                    >
                      <t.icon className={cn("h-6 w-6", s.type === t.k ? "text-brand-700" : "text-ink-500")} />
                      <span>
                        <span className="block text-sm font-semibold text-ink-900">{UNIT_TYPES[t.k]}</span>
                        <span className="block text-xs text-ink-500">{t.hint}</span>
                      </span>
                    </button>
                  ))}
                </div>
              </Field>

              {agent && mode === "create" && (
                <div className="grid gap-4 rounded-2xl border border-blue-200 bg-blue-50/60 p-4 sm:grid-cols-2">
                  <p className="text-[13px] leading-relaxed text-blue-950 sm:col-span-2">
                    The owner gets a text message and must confirm with their own login before anything goes live. Use the owner’s real number.
                  </p>
                  <Field label="Owner’s name" required>
                    <input className="input" value={s.ownerName ?? ""} maxLength={60} onChange={(e) => set("ownerName", e.target.value)} />
                  </Field>
                  <Field label="Owner’s mobile number" required>
                    <input className="input num" inputMode="tel" value={s.ownerPhone ?? ""} maxLength={20} placeholder="017XXXXXXXX" onChange={(e) => set("ownerPhone", e.target.value)} />
                  </Field>
                </div>
              )}

              <Field label="Area" required hint={agent ? "Only the areas you are approved for" : undefined}>
                <AreaCombobox
                  allowed={agent?.areas}
                  value={s.area}
                  onChange={(slug) => {
                    set("area", slug);
                    const a = getArea(slug);
                    if (a && !s.pinMoved) setS((p) => ({ ...p, area: slug, lat: a.lat, lng: a.lng }));
                  }}
                />
              </Field>

              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Building name" hint="Optional">
                  <input className="input" value={s.buildingName} onChange={(e) => set("buildingName", e.target.value)} placeholder="e.g. Green Haven" />
                </Field>
                <Field label="House / holding no." hint="Shared only after contact">
                  <input className="input" value={s.houseNo} onChange={(e) => set("houseNo", e.target.value)} placeholder="e.g. House 24" />
                </Field>
                <Field label="Road">
                  <input className="input" value={s.road} onChange={(e) => set("road", e.target.value)} placeholder="e.g. Road 7" />
                </Field>
                <Field label="Block / sector / section">
                  <input className="input" value={s.block} onChange={(e) => set("block", e.target.value)} placeholder="e.g. C" />
                </Field>
              </div>

              <Field label="Nearest landmark" hint="How a rickshaw puller or delivery rider would find it. Shown on the listing.">
                <input
                  className="input"
                  value={s.landmark ?? ""}
                  onChange={(e) => set("landmark", e.target.value)}
                  maxLength={100}
                  placeholder="e.g. Behind Gulshan 2 DCC market, next to the mosque"
                />
              </Field>

              <Field label="Pin your building on the map" hint="Tap the map or drag the pin. Tenants see only an approximate area.">
                <div className="relative h-72 overflow-hidden rounded-2xl border border-ink-200">
                  <PinPicker lat={s.lat} lng={s.lng} onChange={(lat, lng) => setS((p) => ({ ...p, lat, lng, pinMoved: true }))} />
                  <button
                    type="button"
                    onClick={() =>
                      navigator.geolocation?.getCurrentPosition(
                        (pos) => setS((p) => ({ ...p, lat: pos.coords.latitude, lng: pos.coords.longitude, pinMoved: true })),
                        () => toast.error("Allow location access, or tap the map instead."),
                      )
                    }
                    className="absolute bottom-3 left-3 z-[400] inline-flex items-center gap-2 rounded-xl bg-white px-3 py-2 text-sm font-semibold text-ink-800 shadow-card hover:bg-ink-50"
                  >
                    <LocateFixed className="h-4 w-4" /> I’m at the building
                  </button>
                </div>
              </Field>
            </div>
          )}

          {/* Step 2 */}
          {step === 1 && (
            <div className="space-y-7">
              <div className="grid gap-4 sm:grid-cols-3">
                {!isCommercial && <Counter label={isResidentialRoom ? "Rooms" : "Bedrooms"} value={s.bedrooms} min={1} max={10} onChange={(v) => set("bedrooms", v)} />}
                <Counter label="Bathrooms" value={s.bathrooms} min={0} max={10} onChange={(v) => set("bathrooms", v)} />
                {!isCommercial && <Counter label="Balconies" value={s.balconies} min={0} max={6} onChange={(v) => set("balconies", v)} />}
              </div>
              <div className="grid gap-4 sm:grid-cols-3">
                <Field label="Size (sq ft)">
                  <input className="input" inputMode="numeric" value={s.sizeSqft} onChange={(e) => set("sizeSqft", e.target.value.replace(/\D/g, ""))} placeholder="e.g. 1250" />
                </Field>
                <Field label="Floor" hint="0 = ground">
                  <input className="input" inputMode="numeric" value={s.floor} onChange={(e) => set("floor", e.target.value.replace(/\D/g, ""))} placeholder="e.g. 4" />
                </Field>
                <Field label="Total floors">
                  <input className="input" inputMode="numeric" value={s.totalFloors} onChange={(e) => set("totalFloors", e.target.value.replace(/\D/g, ""))} placeholder="e.g. 7" />
                </Field>
              </div>
              <Field label="Furnishing">
                <Segmented options={Object.entries(FURNISHING) as [Furnishing, string][]} value={s.furnishing} onChange={(v) => set("furnishing", v)} />
              </Field>
            </div>
          )}

          {/* Step 3 */}
          {step === 2 && (
            <div className="space-y-7">
              <div className="grid gap-4 sm:grid-cols-3">
                <Field label="Monthly rent (৳)" required>
                  <MoneyInput value={s.rent} onChange={(v) => set("rent", v)} placeholder="25,000" />
                </Field>
                <Field label="Service charge (৳)" hint="Lift, guard, generator, cleaning">
                  <MoneyInput value={s.serviceCharge} onChange={(v) => set("serviceCharge", v)} placeholder="3,000" />
                </Field>
                <Field label="Utilities estimate (৳)" hint="Gas, water, electricity per month">
                  <MoneyInput value={s.utilityEstimate} onChange={(v) => set("utilityEstimate", v)} placeholder="2,500" />
                </Field>
              </div>
              <Field label="Advance">
                <Segmented
                  options={[0, 1, 2, 3, 4, 6].map((m) => [m, m === 0 ? "None" : `${m} ${m === 1 ? "month" : "months"}`] as [number, string])}
                  value={s.advanceMonths}
                  onChange={(v) => set("advanceMonths", v)}
                />
                {s.advanceMonths > 1 && (
                  <p className="mt-2.5 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-[13px] leading-relaxed text-amber-900">
                    Section 10 of the Premises Rent Control Act 1991 limits advance rent to one month’s rent unless the Rent Controller approves more. Asking
                    for more is common, but a tenant can challenge it.
                  </p>
                )}
              </Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Cooking gas">
                  <Segmented options={Object.entries(GAS) as [keyof typeof GAS, string][]} value={s.gas} onChange={(v) => set("gas", v)} />
                </Field>
                <Field label="Electricity">
                  <Segmented options={Object.entries(ELECTRICITY) as [keyof typeof ELECTRICITY, string][]} value={s.electricity} onChange={(v) => set("electricity", v)} />
                </Field>
              </div>
              <Toggle label="Rent is negotiable" hint="Shows a “Negotiable” tag on your listing" checked={s.negotiable} onChange={(v) => set("negotiable", v)} />

              {agent && (
                <div className="rounded-2xl border border-ink-200 p-5">
                  <div className="mb-3 text-sm font-semibold text-ink-800">Your charge for this home</div>
                  <FeeEditor value={fee} onChange={(v) => set("agentFee", v)} maxPercent={agent.maxPercent} rent={n(s.rent)} />
                  <p className="mt-3 text-xs leading-relaxed text-ink-500">
                    Tenants see this before they message you. It is due only after the tenant and the owner sign the agreement
                    {mode === "edit" ? ". If the owner would pay more than they agreed to, they must confirm again" : ""}.
                  </p>
                </div>
              )}

              <div className="rounded-2xl bg-ink-900 p-5 text-white">
                <div className="text-sm text-white/60">Tenants will see</div>
                <div className="mt-1 flex flex-wrap items-baseline gap-x-6 gap-y-1">
                  <div>
                    <span className="text-2xl font-semibold">{formatBDT(total)}</span>
                    <span className="text-white/60"> total per month</span>
                  </div>
                  <div className="text-white/80">
                    Advance {s.advanceMonths ? formatBDT(n(s.rent) * s.advanceMonths) : "none"}
                  </div>
                </div>
                <p className="mt-2 text-xs text-white/50">Showing the full cost upfront gets you fewer wasted calls.</p>
              </div>
            </div>
          )}

          {/* Step 4 */}
          {step === 3 && (
            <div className="space-y-7">
              <Field label="Who can rent this home?" hint="Leave all unselected if anyone is welcome">
                <div className="flex flex-wrap gap-2">
                  {ELIGIBILITY_KEYS.map((k) => (
                    <button key={k} type="button" className="chip" data-active={s.eligibility.includes(k)} onClick={() => toggleIn("eligibility", k)}>
                      {s.eligibility.includes(k) && <Check className="h-3.5 w-3.5" />}
                      {ELIGIBILITY[k]}
                    </button>
                  ))}
                </div>
                <p className="mt-3 text-xs text-ink-500">Listings may not restrict tenants by religion, ethnicity or profession.</p>
              </Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Available from">
                  <input type="month" className="input" value={s.availableFrom} onChange={(e) => set("availableFrom", e.target.value)} />
                </Field>
                <Field label="Minimum stay">
                  <select className="input" value={s.minStayMonths} onChange={(e) => set("minStayMonths", Number(e.target.value))}>
                    {[1, 3, 6, 12, 24, 36].map((m) => (
                      <option key={m} value={m}>
                        {m} {m === 1 ? "month" : "months"}
                      </option>
                    ))}
                  </select>
                </Field>
              </div>
              <Toggle label="Pets allowed" hint="Cats, birds or other small pets" checked={s.petsAllowed} onChange={(v) => set("petsAllowed", v)} />
            </div>
          )}

          {/* Step 5 */}
          {step === 4 && (
            <div className="space-y-7">
              <Field label="Facilities">
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {FACILITY_KEYS.map((k) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => toggleIn("facilities", k)}
                      className={cn(
                        "flex items-center gap-2.5 rounded-xl border px-3.5 py-3 text-left text-sm font-medium transition",
                        s.facilities.includes(k) ? "border-brand-600 bg-brand-50 text-brand-900 ring-1 ring-brand-600" : "border-ink-200 text-ink-700 hover:bg-ink-50",
                      )}
                    >
                      <FacilityIcon k={k} className={cn("h-[18px] w-[18px]", s.facilities.includes(k) ? "text-brand-700" : "text-ink-500")} />
                      {FACILITIES[k]}
                    </button>
                  ))}
                </div>
              </Field>
              <Field label="Listing title" required>
                <div className="flex gap-2">
                  <input className="input" maxLength={120} value={s.title} onChange={(e) => set("title", e.target.value)} placeholder="e.g. Bright 3-bed family flat near Road 27" />
                  <Button type="button" variant="secondary" onClick={() => set("title", suggestTitle(s))} title="Suggest a title">
                    <Wand2 className="h-4 w-4" /> <span className="hidden sm:inline">Suggest</span>
                  </Button>
                </div>
              </Field>
              <Field label="Description" hint={`${s.description.length}/3000`}>
                <textarea
                  className="input"
                  rows={7}
                  maxLength={3000}
                  value={s.description}
                  onChange={(e) => set("description", e.target.value)}
                  placeholder="Describe light and ventilation, the kitchen, nearby schools, markets and bus stops, and anything a tenant should know. You can write in Bangla or English."
                />
              </Field>
            </div>
          )}

          {/* Step 6 */}
          {step === 5 && (
            <div className="space-y-7">
              <Field label="Photos" hint="At least 3. The first photo is the cover. Bright daytime photos of every room work best.">
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {s.images.map((img, i) => (
                    <div key={img.url} className="group relative aspect-[4/3] overflow-hidden rounded-xl bg-ink-100">
                      <img src={img.url.replace("w=1400", "w=500")} alt={`Photo ${i + 1}`} className="h-full w-full object-cover" />
                      {i === 0 && <span className="absolute left-2 top-2 rounded-full bg-white/95 px-2 py-0.5 text-[11px] font-semibold text-ink-900">Cover</span>}
                      <div className="absolute inset-x-2 bottom-2 flex justify-between opacity-100 transition sm:opacity-0 sm:group-hover:opacity-100">
                        <div className="flex gap-1">
                          <IconBtn label="Move left" onClick={() => moveImage(i, -1)} disabled={i === 0}><ChevronLeft className="h-4 w-4" /></IconBtn>
                          <IconBtn label="Move right" onClick={() => moveImage(i, 1)} disabled={i === s.images.length - 1}><ChevronRight className="h-4 w-4" /></IconBtn>
                          {i > 0 && (
                            <IconBtn label="Make cover" onClick={() => setS((p) => ({ ...p, images: [p.images[i], ...p.images.filter((_, j) => j !== i)] }))}>
                              <Star className="h-4 w-4" />
                            </IconBtn>
                          )}
                        </div>
                        <IconBtn label="Remove photo" onClick={() => setS((p) => ({ ...p, images: p.images.filter((_, j) => j !== i) }))}>
                          <Trash2 className="h-4 w-4" />
                        </IconBtn>
                      </div>
                    </div>
                  ))}
                  {Array.from({ length: uploading }).map((_, i) => (
                    <div key={`u${i}`} className="flex aspect-[4/3] items-center justify-center rounded-xl bg-ink-100">
                      <Loader2 className="h-6 w-6 animate-spin text-ink-500" />
                    </div>
                  ))}
                  {s.images.length < 20 && (
                    <button
                      type="button"
                      onClick={() => fileRef.current?.click()}
                      disabled={!!uploading}
                      className="flex aspect-[4/3] flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-ink-300 text-ink-500 transition hover:border-brand-500 hover:bg-brand-50 hover:text-brand-700"
                    >
                      <ImagePlus className="h-7 w-7" />
                      <span className="text-sm font-semibold">Add photos</span>
                    </button>
                  )}
                </div>
                <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" multiple hidden onChange={(e) => onFiles(e.target.files)} />
              </Field>

              <div className="rounded-2xl border border-ink-200 p-5">
                <Toggle label="Allow phone calls" hint="Your number is shown only to logged-in tenants who tap “Show phone number”" checked={s.allowCall} onChange={(v) => set("allowCall", v)} />
                {s.allowCall && (
                  <div className="mt-3 grid max-w-sm grid-cols-2 gap-3">
                    <Field label="Calls from">
                      <input type="time" className="input" value={s.callFrom} onChange={(e) => set("callFrom", e.target.value)} />
                    </Field>
                    <Field label="Until">
                      <input type="time" className="input" value={s.callTo} onChange={(e) => set("callTo", e.target.value)} />
                    </Field>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Nav */}
          <div className="mt-10 flex items-center justify-between border-t border-ink-100 pt-6">
            <Button variant="ghost" onClick={() => go(-1)} disabled={step === 0}>
              <ArrowLeft className="h-4 w-4" /> Back
            </Button>
            {step < STEPS.length - 1 ? (
              <Button onClick={() => go(1)}>
                Continue <ArrowRight className="h-4 w-4" />
              </Button>
            ) : (
              <Button onClick={submit} disabled={submitting || !!uploading} size="lg">
                {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                {mode === "create" ? (agent ? "Send to the owner" : "Publish To-Let") : "Save changes"}
              </Button>
            )}
          </div>
        </div>

        {/* Live preview */}
        <aside className="hidden lg:block">
          <div className="sticky top-24">
            <div className="mb-3 text-sm font-semibold text-ink-500">Preview: how tenants see it</div>
            <div className="pointer-events-none rounded-xl border border-ink-200/70 bg-white p-4 shadow-card">
              {preview.images.length ? (
                <ListingCard l={preview} />
              ) : (
                <div>
                  <div className="flex aspect-[4/3] items-center justify-center rounded-2xl bg-ink-100 text-ink-500">
                    <ImagePlus className="h-8 w-8" />
                  </div>
                  <div className="mt-3.5 text-lg font-semibold">{n(s.rent) ? formatBDT(n(s.rent)) : "৳—"}<span className="text-sm font-medium text-ink-500"> /month</span></div>
                  <div className="mt-1 line-clamp-2 text-[15px] font-semibold text-ink-800">{preview.title}</div>
                  <div className="mt-1 text-[13px] text-ink-500">{preview.areaName} · {UNIT_TYPES[s.type]}</div>
                </div>
              )}
            </div>
            <ul className="mt-4 space-y-2 text-sm text-ink-500">
              <Check1 ok={!!s.area}>Area and map pin</Check1>
              <Check1 ok={n(s.rent) >= 1000}>Rent and total cost</Check1>
              <Check1 ok={s.title.trim().length >= 10}>Clear title</Check1>
              <Check1 ok={s.description.trim().length >= 80}>Description of 80+ characters</Check1>
              <Check1 ok={s.images.length >= 3}>At least 3 photos ({s.images.length})</Check1>
            </ul>
          </div>
        </aside>
      </div>
    </div>
  );
}

function Field({ label, hint, required, children }: { label: string; hint?: string; required?: boolean; children: React.ReactNode }) {
  return (
    <div>
      <div className="mb-2">
        <span className="block text-sm font-semibold text-ink-800">
          {label}
          {required && <span className="text-red-500"> *</span>}
        </span>
        {hint && <span className="mt-0.5 block text-xs text-ink-500">{hint}</span>}
      </div>
      {children}
    </div>
  );
}

function Counter({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (v: number) => void }) {
  return (
    <div className="flex items-center justify-between rounded-2xl border border-ink-200 px-4 py-3">
      <span className="text-sm font-semibold text-ink-800">{label}</span>
      <div className="flex items-center gap-3">
        <button type="button" onClick={() => onChange(Math.max(min, value - 1))} disabled={value <= min} className="flex h-8 w-8 items-center justify-center rounded-full border border-ink-200 text-ink-700 hover:bg-ink-50 disabled:opacity-30" aria-label={`Fewer ${label.toLowerCase()}`}>
          <Minus className="h-4 w-4" />
        </button>
        <span className="w-5 text-center font-semibold tabular-nums">{value}</span>
        <button type="button" onClick={() => onChange(Math.min(max, value + 1))} disabled={value >= max} className="flex h-8 w-8 items-center justify-center rounded-full border border-ink-200 text-ink-700 hover:bg-ink-50 disabled:opacity-30" aria-label={`More ${label.toLowerCase()}`}>
          <Plus className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}

function Segmented<T extends string | number>({ options, value, onChange }: { options: [T, string][]; value: T; onChange: (v: T) => void }) {
  return (
    <div className="flex flex-wrap gap-2">
      {options.map(([v, label]) => (
        <button key={String(v)} type="button" className="chip" data-active={value === v} onClick={() => onChange(v)}>
          {label}
        </button>
      ))}
    </div>
  );
}

function MoneyInput({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder?: string }) {
  const shown = value ? Number(value).toLocaleString("en-IN") : "";
  return (
    <div className="relative">
      <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-500">৳</span>
      <input className="input pl-8 tabular-nums" inputMode="numeric" value={shown} placeholder={placeholder} onChange={(e) => onChange(e.target.value.replace(/\D/g, "").slice(0, 8))} />
    </div>
  );
}

function Toggle({ label, hint, checked, onChange }: { label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-4">
      <span>
        <span className="block text-sm font-semibold text-ink-800">{label}</span>
        {hint && <span className="block text-sm text-ink-500">{hint}</span>}
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={cn("relative h-7 w-12 shrink-0 rounded-full transition", checked ? "bg-brand-600" : "bg-ink-300")}
      >
        <span className={cn("absolute top-1 h-5 w-5 rounded-full bg-white shadow transition", checked ? "left-6" : "left-1")} />
      </button>
    </label>
  );
}

function IconBtn({ label, onClick, disabled, children }: { label: string; onClick: () => void; disabled?: boolean; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} aria-label={label} title={label} className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/95 text-ink-800 shadow-sm hover:bg-white disabled:opacity-40">
      {children}
    </button>
  );
}

function Check1({ ok, children }: { ok: boolean; children: React.ReactNode }) {
  return (
    <li className="flex items-center gap-2">
      <span className={cn("flex h-5 w-5 items-center justify-center rounded-full", ok ? "bg-brand-600 text-white" : "border border-ink-300")}>{ok && <Check className="h-3 w-3" />}</span>
      <span className={ok ? "text-ink-800" : ""}>{children}</span>
    </li>
  );
}
