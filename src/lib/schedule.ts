/*
 * Viewing slots. Owners set weekly hours in Dhaka time (UTC+6, no daylight saving),
 * so local time is computed with a fixed offset instead of the server's time zone.
 */
import { VIEWING_BOOKING_DAYS, VIEWING_MIN_NOTICE_HOURS } from "./constants";

const OFFSET_MS = 6 * 3_600_000;

export type ViewingSettings = {
  days: number[];
  from: string;
  to: string;
  slotMinutes: number;
};

export const DEFAULT_VIEWING: ViewingSettings = {
  days: [0, 1, 2, 3, 4, 5, 6],
  from: "10:00",
  to: "19:00",
  slotMinutes: 30,
};

export function normalizeViewing(v: Partial<ViewingSettings> | null | undefined): ViewingSettings {
  return {
    days: v?.days?.length ? [...v.days] : DEFAULT_VIEWING.days,
    from: v?.from || DEFAULT_VIEWING.from,
    to: v?.to || DEFAULT_VIEWING.to,
    slotMinutes: v?.slotMinutes || DEFAULT_VIEWING.slotMinutes,
  };
}

const minutesOf = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
};

export type SlotDay = { date: string; label: string; slots: { startsAt: string; label: string }[] };

/**
 * Bookable slots for the next VIEWING_BOOKING_DAYS days.
 * `busy` holds existing requested/confirmed viewings for the listing; overlapping slots are removed.
 */
export function buildSlots(settings: ViewingSettings, busy: { startsAt: Date; endsAt: Date }[], now = new Date()): SlotDay[] {
  const earliest = now.getTime() + VIEWING_MIN_NOTICE_HOURS * 3_600_000;
  const from = minutesOf(settings.from);
  const to = minutesOf(settings.to);
  const step = settings.slotMinutes;
  const days: SlotDay[] = [];

  // "Today" in Dhaka.
  const local = new Date(now.getTime() + OFFSET_MS);
  const y = local.getUTCFullYear();
  const m = local.getUTCMonth();
  const d = local.getUTCDate();

  for (let i = 0; i < VIEWING_BOOKING_DAYS; i++) {
    const dayUtcMidnight = Date.UTC(y, m, d + i); // midnight of that Dhaka date, as if it were UTC
    const weekday = new Date(dayUtcMidnight).getUTCDay();
    if (!settings.days.includes(weekday)) continue;
    const slots: SlotDay["slots"] = [];
    for (let t = from; t + step <= to; t += step) {
      const start = dayUtcMidnight + t * 60_000 - OFFSET_MS;
      const end = start + step * 60_000;
      if (start < earliest) continue;
      if (busy.some((b) => start < b.endsAt.getTime() && end > b.startsAt.getTime())) continue;
      const h = Math.floor(t / 60);
      const label = `${((h + 11) % 12) + 1}:${String(t % 60).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`;
      slots.push({ startsAt: new Date(start).toISOString(), label });
    }
    if (!slots.length) continue;
    const dayDate = new Date(dayUtcMidnight);
    days.push({
      date: dayDate.toISOString().slice(0, 10),
      label: i === 0 ? "Today" : i === 1 ? "Tomorrow" : dayDate.toLocaleDateString("en-GB", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" }),
      slots,
    });
  }
  return days;
}

/** True when `startsAt` is one of the listing's bookable slots right now. */
export function isBookableSlot(settings: ViewingSettings, busy: { startsAt: Date; endsAt: Date }[], startsAt: Date, now = new Date()) {
  const iso = startsAt.toISOString();
  return buildSlots(settings, busy, now).some((d) => d.slots.some((s) => s.startsAt === iso));
}
