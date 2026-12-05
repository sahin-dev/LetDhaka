export type Area = {
  slug: string;
  name: string;
  nameBn: string;
  zone: "North" | "South";
  lat: number;
  lng: number;
  aliases?: string[];
};

/** Dhaka neighbourhoods with approximate centre points. Source of truth for area search and pins. */
export const AREAS: Area[] = [
  { slug: "dhanmondi", name: "Dhanmondi", nameBn: "ধানমন্ডি", zone: "South", lat: 23.7465, lng: 90.376, aliases: ["dhanmondi r/a", "dhanmandi"] },
  { slug: "gulshan", name: "Gulshan", nameBn: "গুলশান", zone: "North", lat: 23.7925, lng: 90.4142, aliases: ["gulshan 1", "gulshan 2", "golshan"] },
  { slug: "banani", name: "Banani", nameBn: "বনানী", zone: "North", lat: 23.794, lng: 90.4043 },
  { slug: "baridhara", name: "Baridhara", nameBn: "বারিধারা", zone: "North", lat: 23.8, lng: 90.418, aliases: ["baridhara doh", "j block"] },
  { slug: "bashundhara", name: "Bashundhara R/A", nameBn: "বসুন্ধরা আ/এ", zone: "North", lat: 23.8193, lng: 90.4526, aliases: ["bashundhara", "boshundhora", "nsu", "aiub"] },
  { slug: "uttara", name: "Uttara", nameBn: "উত্তরা", zone: "North", lat: 23.8759, lng: 90.3795, aliases: ["uttora", "sector"] },
  { slug: "mirpur-1", name: "Mirpur 1", nameBn: "মিরপুর ১", zone: "North", lat: 23.7957, lng: 90.3537, aliases: ["mirpur"] },
  { slug: "mirpur-10", name: "Mirpur 10", nameBn: "মিরপুর ১০", zone: "North", lat: 23.8069, lng: 90.3687, aliases: ["mirpur", "kazipara", "shewrapara"] },
  { slug: "pallabi", name: "Pallabi (Mirpur 12)", nameBn: "পল্লবী", zone: "North", lat: 23.826, lng: 90.365, aliases: ["mirpur 12", "mirpur 11"] },
  { slug: "mirpur-dohs", name: "Mirpur DOHS", nameBn: "মিরপুর ডিওএইচএস", zone: "North", lat: 23.8366, lng: 90.3693 },
  { slug: "mohammadpur", name: "Mohammadpur", nameBn: "মোহাম্মদপুর", zone: "North", lat: 23.7662, lng: 90.3589, aliases: ["mohammadpur housing", "tajmahal road"] },
  { slug: "lalmatia", name: "Lalmatia", nameBn: "লালমাটিয়া", zone: "North", lat: 23.755, lng: 90.368 },
  { slug: "shyamoli", name: "Shyamoli", nameBn: "শ্যামলী", zone: "North", lat: 23.7743, lng: 90.3653, aliases: ["adabor", "ring road"] },
  { slug: "agargaon", name: "Agargaon", nameBn: "আগারগাঁও", zone: "North", lat: 23.778, lng: 90.379, aliases: ["taltola"] },
  { slug: "tejgaon", name: "Tejgaon", nameBn: "তেজগাঁও", zone: "North", lat: 23.758, lng: 90.3897, aliases: ["farmgate", "karwan bazar"] },
  { slug: "mohakhali", name: "Mohakhali", nameBn: "মহাখালী", zone: "North", lat: 23.778, lng: 90.4, aliases: ["mohakhali dohs"] },
  { slug: "niketan", name: "Niketan", nameBn: "নিকেতন", zone: "North", lat: 23.774, lng: 90.413 },
  { slug: "badda", name: "Badda", nameBn: "বাড্ডা", zone: "North", lat: 23.7808, lng: 90.4267, aliases: ["merul badda", "uttar badda", "notun bazar"] },
  { slug: "khilkhet", name: "Khilkhet", nameBn: "খিলক্ষেত", zone: "North", lat: 23.829, lng: 90.422, aliases: ["nikunja"] },
  { slug: "rampura", name: "Rampura", nameBn: "রামপুরা", zone: "North", lat: 23.7613, lng: 90.4219 },
  { slug: "banasree", name: "Banasree", nameBn: "বনশ্রী", zone: "South", lat: 23.763, lng: 90.437, aliases: ["banashree", "bonosree"] },
  { slug: "aftabnagar", name: "Aftabnagar", nameBn: "আফতাবনগর", zone: "North", lat: 23.768, lng: 90.447 },
  { slug: "panthapath", name: "Panthapath", nameBn: "পান্থপথ", zone: "South", lat: 23.7516, lng: 90.387, aliases: ["green road"] },
  { slug: "kalabagan", name: "Kalabagan", nameBn: "কলাবাগান", zone: "South", lat: 23.747, lng: 90.383 },
  { slug: "moghbazar", name: "Moghbazar", nameBn: "মগবাজার", zone: "South", lat: 23.749, lng: 90.405, aliases: ["eskaton", "boro moghbazar"] },
  { slug: "malibagh", name: "Malibagh", nameBn: "মালিবাগ", zone: "South", lat: 23.748, lng: 90.414, aliases: ["mouchak"] },
  { slug: "shantinagar", name: "Shantinagar", nameBn: "শান্তিনগর", zone: "South", lat: 23.74, lng: 90.414, aliases: ["siddheswari"] },
  { slug: "khilgaon", name: "Khilgaon", nameBn: "খিলগাঁও", zone: "South", lat: 23.7515, lng: 90.426, aliases: ["taltola khilgaon"] },
  { slug: "motijheel", name: "Motijheel", nameBn: "মতিঝিল", zone: "South", lat: 23.733, lng: 90.4172, aliases: ["arambagh", "fakirapool"] },
  { slug: "azimpur", name: "Azimpur", nameBn: "আজিমপুর", zone: "South", lat: 23.729, lng: 90.385 },
  { slug: "lalbagh", name: "Lalbagh", nameBn: "লালবাগ", zone: "South", lat: 23.7186, lng: 90.388, aliases: ["old dhaka", "puran dhaka"] },
  { slug: "wari", name: "Wari", nameBn: "ওয়ারী", zone: "South", lat: 23.7183, lng: 90.4189, aliases: ["old dhaka", "tikatuli"] },
  { slug: "jatrabari", name: "Jatrabari", nameBn: "যাত্রাবাড়ী", zone: "South", lat: 23.7104, lng: 90.4347, aliases: ["shonir akhra"] },
];

export const AREA_BY_SLUG = new Map(AREAS.map((a) => [a.slug, a]));

export function getArea(slug?: string | null) {
  return slug ? AREA_BY_SLUG.get(slug) : undefined;
}

/** Matches English, Bangla and common phonetic spellings. */
export function searchAreas(query: string, limit = 8): Area[] {
  const q = query.trim().toLowerCase();
  if (!q) return AREAS.slice(0, limit);
  const scored = AREAS.map((a) => {
    const names = [a.name.toLowerCase(), a.nameBn, a.slug.replace(/-/g, " "), ...(a.aliases ?? [])];
    let score = 0;
    for (const n of names) {
      if (n === q) score = Math.max(score, 3);
      else if (n.startsWith(q)) score = Math.max(score, 2);
      else if (n.includes(q)) score = Math.max(score, 1);
    }
    return { a, score };
  })
    .filter((x) => x.score > 0)
    .sort((x, y) => y.score - x.score);
  return scored.slice(0, limit).map((x) => x.a);
}

/** Great-circle distance in km. */
export function distanceKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

/** Rough Dhaka commute estimate: road distance ≈ 1.3× straight line, ~14 km/h average in traffic. */
export function commuteMinutes(km: number) {
  return Math.max(5, Math.round(((km * 1.3) / 14) * 60));
}
