const bdt = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });

/** ৳1,50,000 — Bangladeshi lakh grouping. */
export function formatBDT(n: number) {
  return `৳${bdt.format(Math.round(n))}`;
}

/** ৳25k, ৳1.2L */
export function formatBDTShort(n: number) {
  if (n >= 100000) return `৳${(n / 100000).toFixed(n % 100000 === 0 ? 0 : 1)}L`;
  if (n >= 1000) return `৳${(n / 1000).toFixed(n % 1000 === 0 ? 0 : 1)}k`;
  return `৳${n}`;
}

export function formatMonth(d: Date | string) {
  return new Date(d).toLocaleDateString("en-GB", { month: "long", year: "numeric" });
}

export function formatDate(d: Date | string) {
  return new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

export function timeAgo(d: Date | string) {
  const s = Math.max(1, Math.floor((Date.now() - new Date(d).getTime()) / 1000));
  if (s < 60) return "just now";
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  const days = Math.floor(h / 24);
  if (days < 30) return `${days}d ago`;
  return formatDate(d);
}

export function isWithinDays(d: Date | string | null, days: number) {
  return !!d && Date.now() - new Date(d).getTime() < days * 86_400_000;
}

export function daysUntil(d: Date | string) {
  return Math.ceil((new Date(d).getTime() - Date.now()) / 86_400_000);
}

/** +8801712345678 → 01712-345678 */
export function formatPhone(p: string) {
  const local = p.replace(/^\+?88/, "");
  return local.length === 11 ? `${local.slice(0, 5)}-${local.slice(5)}` : local;
}

/** Normalises Bangladeshi mobile numbers to +8801XXXXXXXXX, or null if invalid. */
export function normalizePhone(input: string) {
  const digits = input.replace(/[^\d]/g, "").replace(/^0088/, "").replace(/^88/, "");
  const local = digits.startsWith("0") ? digits : `0${digits}`;
  return /^01[3-9]\d{8}$/.test(local) ? `+88${local}` : null;
}

export function maskPhone(p: string) {
  const local = formatPhone(p);
  return `${local.slice(0, 4)}•••-••${local.slice(-4, -2)}••`;
}

/* Dhaka is UTC+6 all year (no daylight saving). Times are always shown in Dhaka time. */
const TZ = "Asia/Dhaka";

/** Fri, 12 Dec · 5:00 pm */
export function formatDateTime(d: Date | string) {
  const date = new Date(d);
  const day = date.toLocaleDateString("en-GB", { timeZone: TZ, weekday: "short", day: "numeric", month: "short" });
  return `${day} · ${formatTime(date)}`;
}

/** 5:00 pm */
export function formatTime(d: Date | string) {
  return new Date(d).toLocaleTimeString("en-US", { timeZone: TZ, hour: "numeric", minute: "2-digit" }).toLowerCase();
}

/** Friday, 12 December 2026 */
export function formatLongDate(d: Date | string) {
  return new Date(d).toLocaleDateString("en-GB", { timeZone: TZ, weekday: "long", day: "numeric", month: "long", year: "numeric" });
}
