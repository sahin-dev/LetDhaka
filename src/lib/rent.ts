/**
 * Rent months, receipts and statements. Pure helpers, safe to import on the client.
 *
 * Bangladesh context:
 * - The Premises Rent Control Act 1991, s.13, requires the landlord to give a signed receipt for every rent
 *   payment at once and to keep a counterfoil. Not giving one is fined at twice the amount (s.27).
 * - The income year runs 1 July to 30 June. Tenants use rent receipts for their return; owners declare
 *   rental income for the same period.
 */

/** "2026-03" → "March 2026" */
export function periodLabel(period: string) {
  const [y, m] = period.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 15)).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
}

const BN_MONTHS = ["জানুয়ারি", "ফেব্রুয়ারি", "মার্চ", "এপ্রিল", "মে", "জুন", "জুলাই", "আগস্ট", "সেপ্টেম্বর", "অক্টোবর", "নভেম্বর", "ডিসেম্বর"];

/** "2026-03" → "মার্চ ২০২৬" */
export function periodLabelBn(period: string) {
  const [y, m] = period.split("-").map(Number);
  return `${BN_MONTHS.at(m - 1)} ${bnDigits(y)}`;
}

/** 25,000 → ২৫,০০০ */
export function bnDigits(value: string | number) {
  return String(value).replace(/\d/g, (d) => "০১২৩৪৫৬৭৮৯".charAt(Number(d)));
}

/** ৳২৫,০০০ with lakh grouping. */
export function formatBDTBn(n: number) {
  return `৳${bnDigits(new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 }).format(Math.round(n)))}`;
}

function addMonth(period: string, n: number) {
  const [y, m] = period.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

/**
 * The months rent has fallen due for, newest first: from the month the tenancy starts up to this month,
 * stopping at the move-out month or the month the tenancy ended.
 */
export function duePeriods(t: { startDate: string; endDate: string; status: string; moveOutDate?: string; endedOn?: string }, today: string) {
  const first = t.startDate.slice(0, 7);
  let last = today.slice(0, 7);
  const stop = t.status === "ended" ? t.endedOn || t.moveOutDate || t.endDate : t.moveOutDate || "";
  if (stop) {
    // Rent for a month is due only if the tenant is still there on its first day.
    const stopMonth = stop.slice(8) === "01" ? addMonth(stop.slice(0, 7), -1) : stop.slice(0, 7);
    if (stopMonth < last) last = stopMonth;
  }
  const out: string[] = [];
  for (let p = first; p <= last && out.length < 120; p = addMonth(p, 1)) out.push(p);
  return out.reverse();
}

/** Rent for a month is paid in advance, by the agreed day of that month. */
export function dueDate(period: string, rentDueDay: number) {
  return `${period}-${String(Math.min(Math.max(rentDueDay, 1), 28)).padStart(2, "0")}`;
}

/** The Bangladeshi income year a month belongs to: "2026-03" → { start: 2025, label: "2025–26" }. */
export function incomeYear(period: string) {
  const [y, m] = period.split("-").map(Number);
  const start = m >= 7 ? y : y - 1;
  return { start, label: `${start}–${String(start + 1).slice(2)}`, from: `${start}-07`, to: `${start + 1}-06` };
}

const ONES = ["", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
const TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];

function belowHundred(n: number) {
  if (n < 20) return ONES.at(n) ?? "";
  const t = TENS.at(Math.floor(n / 10)) ?? "";
  return n % 10 ? `${t}-${ONES.at(n % 10)}` : t;
}

function belowThousand(n: number) {
  const h = Math.floor(n / 100);
  const r = n % 100;
  return [h ? `${ONES.at(h)} hundred` : "", r ? belowHundred(r) : ""].filter(Boolean).join(" ");
}

/** 150000 → "One lakh fifty thousand taka only", in the South Asian system used on Bangladeshi receipts. */
export function amountInWords(amount: number) {
  let n = Math.round(amount);
  if (n === 0) return "Zero taka only";
  const parts: string[] = [];
  const crore = Math.floor(n / 10_000_000);
  n %= 10_000_000;
  const lakh = Math.floor(n / 100_000);
  n %= 100_000;
  const thousand = Math.floor(n / 1000);
  n %= 1000;
  if (crore) parts.push(`${crore >= 1000 ? amountInWords(crore).replace(/ taka only$/i, "").toLowerCase() : belowThousand(crore)} crore`);
  if (lakh) parts.push(`${belowHundred(lakh)} lakh`);
  if (thousand) parts.push(`${belowHundred(thousand)} thousand`);
  if (n) parts.push(belowThousand(n));
  const text = `${parts.join(" ")} taka only`;
  return text.charAt(0).toUpperCase() + text.slice(1);
}
