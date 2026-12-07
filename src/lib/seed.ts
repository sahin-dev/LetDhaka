/* Demo data for local development. Never imports server-only modules so it can run from scripts. */
import { AREAS } from "./areas";
import type { Eligibility, Facility, UnitType } from "./constants";
import { computeSeal, draftTerms, hashTerms, tenancyEnd } from "./agreements";
import { getArea } from "./areas";
import { formatPhone } from "./format";
import { computeQuality } from "./listings";
import { Agreement, AgentProfile, Conversation, Counter, Listing, Mandate, Message, Notification, RentPayment, Report, Review, SavedSearch, Tenancy, User, Viewing } from "./models";

export const DEMO = {
  admin: "+8801700000000",
  landlord: "+8801711000001",
  tenant: "+8801711000002",
};

const img = (id: string) => `https://images.unsplash.com/photo-${id}?auto=format&fit=crop&w=1400&q=70`;
const PHOTOS = {
  living: [
    "1502672260266-1c1ef2d93688", "1522708323590-d24dbb6b0267", "1560448204-e02f11c3d0e2", "1493809842364-78817add7ffb",
    "1600607687939-ce8a6c25118c", "1586023492125-27b2c045efd7", "1616594039964-ae9021a400a0", "1618221195710-dd6b41faaea6",
    "1600210492486-724fe5c67fb0", "1554995207-c18c203602cb", "1513694203232-719a280e022f", "1567767292278-a4f21aa2d36e",
  ],
  bedroom: ["1505691938895-1758d7feb511", "1540518614846-7eded433c457", "1595526114035-0d45ed16cfbf", "1617806118233-18e1de247200", "1631049307264-da0ec9d70304", "1507089947368-19c1da9775ae"],
  kitchen: ["1484154218962-a197022b5858", "1556909114-f6e7ad7d3136", "1600566753190-17f0baa2a6c3"],
  bath: ["1552321554-5fefe8c9ef14"],
  exterior: ["1600585154340-be6161a56a0c", "1600596542815-ffad4c1539a9", "1574362848149-11496d93a7c7", "1545324418-cc1a3fa10c00", "1512917774080-9991f1c4c750", "1460317442991-0ec209397118", "1580587771525-78b9dba3b914", "1598928506311-c55ded91a20c"],
};

function rng(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const PREMIUM = new Set(["gulshan", "banani", "baridhara"]);
const UPPER = new Set(["dhanmondi", "bashundhara", "uttara", "lalmatia", "niketan", "mirpur-dohs", "panthapath", "mohakhali"]);

const ROADS = ["Road 2", "Road 7", "Road 11", "Road 27", "Road 4/A", "Lane 3", "Road 13", "Road 9", "Avenue 5", "Road 21"];
const BUILDINGS = ["Green Haven", "Nirob Neer", "Shanti Kunja", "Rupayan Tower", "Sheltech Orchid", "Concord Lake View", "Navana Palm", "Bay's Garden", "Asiatic Home", "Amin Villa", "Mona Lisa", "Doreen Tower"];
const LANDLORDS = [
  { phone: DEMO.landlord, name: "Rahim Uddin" },
  { phone: "+8801711000003", name: "Nasrin Akter" },
  { phone: "+8801711000004", name: "Kamal Hossain" },
  { phone: "+8801711000005", name: "Farzana Rahman" },
  { phone: "+8801711000006", name: "Shahana Begum" },
  { phone: "+8801711000007", name: "Habib Mia" },
];

type Spec = { type: UnitType; beds: number; baths: number; size: number; rent: [number, number]; elig: Eligibility[] };

function specFor(type: UnitType, area: string, r: () => number): Spec {
  const tier = PREMIUM.has(area) ? 2.6 : UPPER.has(area) ? 1.5 : 1;
  const pick = <T,>(xs: T[]) => xs[Math.floor(r() * xs.length)];
  switch (type) {
    case "family_flat": {
      const beds = pick([2, 3, 3, 3, 4]);
      const base = beds === 2 ? 16000 : beds === 3 ? 22000 : 32000;
      return { type, beds, baths: beds === 2 ? 2 : 3, size: beds * 380 + Math.round(r() * 300), rent: [base * tier, base * tier * 1.35], elig: pick([["family"], ["family", "couple"], ["family", "couple", "working_women"]]) as Eligibility[] };
    }
    case "bachelor_flat":
      return { type, beds: pick([2, 3]), baths: 2, size: 850 + Math.round(r() * 300), rent: [12000 * tier, 18000 * tier], elig: pick([["bachelor_male", "student"], ["bachelor_female", "working_women", "student"], ["bachelor_male"]]) as Eligibility[] };
    case "sublet":
      return { type, beds: 1, baths: 1, size: 180 + Math.round(r() * 80), rent: [6000 * Math.sqrt(tier), 9500 * Math.sqrt(tier)], elig: pick([["working_women", "bachelor_female"], ["bachelor_male", "student"], ["couple"]]) as Eligibility[] };
    case "seat":
      return { type, beds: 1, baths: 1, size: 120, rent: [3000, 5500], elig: pick([["student", "bachelor_male"], ["student", "bachelor_female"]]) as Eligibility[] };
    case "hostel":
      return { type, beds: 1, baths: 1, size: 150, rent: [5500, 9000], elig: ["working_women", "bachelor_female", "student"] };
    case "office":
      return { type, beds: 0, baths: 2, size: 1200 + Math.round(r() * 1500), rent: [35000 * tier, 70000 * tier], elig: [] };
    case "shop":
      return { type, beds: 0, baths: 0, size: 150 + Math.round(r() * 200), rent: [15000 * tier, 30000 * tier], elig: [] };
  }
}

function titleFor(s: Spec, areaName: string, r: () => number) {
  const adj = ["Bright", "Spacious", "Airy", "Well-kept", "Newly painted", "South-facing", "Quiet", "Modern"][Math.floor(r() * 8)];
  switch (s.type) {
    case "family_flat":
      return `${adj} ${s.beds}-bed family flat in ${areaName}`;
    case "bachelor_flat":
      return `${s.beds}-room bachelor flat in ${areaName}`;
    case "sublet":
      return `Furnished sublet room in ${areaName}`;
    case "seat":
      return `Mess seat with meals near ${areaName}`;
    case "hostel":
      return `Safe women's hostel room in ${areaName}`;
    case "office":
      return `${s.size.toLocaleString("en-IN")} sq ft office space in ${areaName}`;
    case "shop":
      return `Road-facing shop in ${areaName}`;
  }
}

function descriptionFor(s: Spec, areaName: string, facilities: Facility[]) {
  const lines: Record<UnitType, string> = {
    family_flat: `A ${s.beds}-bedroom, ${s.baths}-bathroom flat of about ${s.size} sq ft in a well-maintained building in ${areaName}. Plenty of natural light and cross-ventilation, tiled floors, and a separate dining space. The kitchen has a gas line connection and space for a fridge. Schools, a kacha bazar and pharmacies are within a 5-minute walk.`,
    bachelor_flat: `Clean flat suitable for working bachelors or students in ${areaName}. ${s.beds} rooms, attached bathrooms, and a shared kitchen. Close to bus stops and food shops. Owner lives in the building and prefers tenants with a stable job or student ID.`,
    sublet: `One furnished room with bed, wardrobe and table inside a family flat in ${areaName}. Shared kitchen, separate bathroom. Wi-Fi included. Quiet household, looking for a long-term, tidy tenant.`,
    seat: `Seat in a 3-person room with bed, table and locker. Two meals a day included. Wi-Fi, filtered water and a cleaner every day. 10 minutes' walk from the main road in ${areaName}.`,
    hostel: `Women-only hostel with 24/7 security guard, CCTV and a female warden. Meals, Wi-Fi and laundry included. Single and twin rooms available in ${areaName}.`,
    office: `Open-plan commercial floor of ${s.size} sq ft, suitable for a software firm, NGO or consultancy in ${areaName}. Lift, generator backup and dedicated parking.`,
    shop: `Ground-floor road-facing shop of ${s.size} sq ft with a shutter and good footfall in ${areaName}. Suitable for pharmacy, grocery, bakery or a mobile shop.`,
  };
  const extra = facilities.length ? ` Building facilities: ${facilities.slice(0, 5).map((f) => f.replace(/_/g, " ")).join(", ")}.` : "";
  return lines[s.type] + extra;
}

export async function seed() {
  const r = rng(20261205);
  await Promise.all([Listing.createIndexes(), User.createIndexes(), Conversation.createIndexes(), Report.createIndexes()]);

  const admin = await User.create({ phone: DEMO.admin, name: "Platform Admin", roles: ["admin"] });
  const landlords: (typeof admin)[] = [];
  for (const l of LANDLORDS) {
    landlords.push(
      await User.create({ phone: l.phone, name: l.name, roles: ["tenant", "landlord"], activeRole: "landlord" }),
    );
  }
  const tenant = await User.create({
    phone: DEMO.tenant,
    name: "Tanvir Ahmed",
    roles: ["tenant"],
    preferences: {
      householdType: "family",
      budgetMin: 18000,
      budgetMax: 40000,
      areas: ["mohammadpur", "dhanmondi", "lalmatia"],
      workArea: "tejgaon",
      unitTypes: ["family_flat"],
      bedrooms: 2,
      mustHaves: ["lift", "gas_line"],
      completed: true,
    },
  });

  const now = Date.now();
  const types: UnitType[] = ["family_flat", "family_flat", "family_flat", "bachelor_flat", "sublet", "family_flat", "seat", "office", "family_flat", "hostel", "shop", "bachelor_flat"];
  const allFacilities: Facility[] = ["lift", "generator", "gas_line", "car_parking", "bike_parking", "security_guard", "cctv", "rooftop", "ips", "wasa_water", "intercom", "fire_exit"];

  const docs = [];
  const total = 64;
  for (let i = 0; i < total; i++) {
    const area = AREAS[i % AREAS.length];
    const type = types[i % types.length];
    const s = specFor(type, area.slug, r);
    const rent = Math.round((s.rent[0] + r() * (s.rent[1] - s.rent[0])) / 500) * 500;
    const service = type === "seat" || type === "hostel" ? 0 : Math.round((rent * (0.06 + r() * 0.08)) / 100) * 100;
    const utility = type === "seat" || type === "hostel" ? 0 : Math.round((1500 + r() * 2500) / 100) * 100;
    const facilities = allFacilities.filter(() => r() < (PREMIUM.has(area.slug) ? 0.8 : 0.5));
    if (type === "family_flat" && !facilities.includes("gas_line") && r() < 0.6) facilities.push("gas_line");
    // Demo landlord gets one listing in each state: live (0), in review (3), rented (9), paused (25).
    const owner = [0, 3, 9, 25].includes(i) ? landlords[0] : landlords[1 + (i % 5)];
    const living = PHOTOS.living[i % PHOTOS.living.length];
    const images =
      type === "shop" || type === "office"
        ? [PHOTOS.exterior[i % 8], PHOTOS.living[(i + 3) % 12], PHOTOS.exterior[(i + 2) % 8]]
        : [living, PHOTOS.bedroom[i % 6], PHOTOS.kitchen[i % 3], PHOTOS.exterior[i % 8], PHOTOS.bath[0], PHOTOS.bedroom[(i + 2) % 6]];
    const daysAgo = Math.floor(r() * 24);
    const publishedAt = new Date(now - daysAgo * 86_400_000 - Math.floor(r() * 20) * 3_600_000);
    const floorsTotal = 5 + Math.floor(r() * 6);
    const availableMonth = new Date();
    availableMonth.setUTCDate(1);
    availableMonth.setUTCMonth(availableMonth.getUTCMonth() + Math.floor(r() * 3));

    let status = "live";
    if (i === 3 || i === 17) status = "pending";
    else if (i === 9 || i === 40) status = "rented";
    else if (i === 25) status = "paused";

    const description = descriptionFor(s, area.name, facilities);
    const road = ROADS[i % ROADS.length];
    const buildingName = type === "seat" ? "" : BUILDINGS[i % BUILDINGS.length];
    const imageObjs = images.map((id) => ({ url: img(id), hash: "" }));
    docs.push({
      owner: owner._id,
      status,
      title: titleFor(s, area.name, r),
      description: i === 17 ? `${description} Booking fee via bKash first to hold the flat.` : description,
      type,
      area: area.slug,
      buildingName,
      houseNo: `House ${10 + Math.floor(r() * 80)}`,
      road,
      block: ["A", "B", "C", "D", "E"][i % 5],
      location: { type: "Point", coordinates: [area.lng + (r() - 0.5) * 0.012, area.lat + (r() - 0.5) * 0.012] },
      bedrooms: s.beds,
      bathrooms: s.baths,
      balconies: type === "family_flat" ? 1 + Math.floor(r() * 2) : 0,
      sizeSqft: s.size,
      floor: type === "shop" ? 0 : 1 + Math.floor(r() * (floorsTotal - 1)),
      totalFloors: floorsTotal,
      furnishing: type === "sublet" || type === "hostel" || type === "seat" ? "furnished" : r() < 0.2 ? "semi" : "unfurnished",
      rent,
      advanceMonths: type === "seat" || type === "hostel" ? 1 : PREMIUM.has(area.slug) ? 3 : 2,
      serviceCharge: service,
      utilityEstimate: utility,
      gas: facilities.includes("gas_line") ? "line" : type === "office" || type === "shop" ? "none" : "cylinder",
      electricity: type === "seat" || type === "hostel" ? "included" : "prepaid",
      negotiable: r() < 0.4,
      totalMonthlyCost: rent + service + utility,
      availableFrom: availableMonth,
      minStayMonths: type === "office" || type === "shop" ? 24 : type === "seat" ? 3 : 12,
      eligibility: s.elig,
      petsAllowed: r() < 0.15,
      facilities,
      images: imageObjs,
      contact: { allowCall: r() < 0.8, callFrom: "10:00", callTo: "20:00", phone: owner.phone },
      moderation: { flags: i === 17 ? ["scam_words"] : i === 3 ? ["price_outlier"] : [], note: "", reviewedBy: null, reviewedAt: null },
      stats: { views: Math.floor(r() * 400), saves: Math.floor(r() * 30), leads: Math.floor(r() * 12), phoneReveals: 0 },
      qualityScore: computeQuality({ images: imageObjs, description, facilities, sizeSqft: s.size, road, buildingName } as never),
      publishedAt: status === "pending" ? null : publishedAt,
      confirmedAt: status === "pending" ? null : publishedAt,
      expiresAt: status === "pending" ? null : new Date(publishedAt.getTime() + 30 * 86_400_000),
      rentedAt: status === "rented" ? new Date() : null,
    });
  }
  const listings = await Listing.insertMany(docs);

  // A conversation between the demo tenant and the demo landlord.
  const target = listings.find((l) => String(l.owner) === String(landlords[0]._id) && l.status === "live" && l.type === "family_flat")!;
  const convo = await Conversation.create({
    listing: target._id,
    tenant: tenant._id,
    landlord: landlords[0]._id,
    status: "contacted",
    leadForm: { householdType: "family", members: 3, occupation: "Software engineer", moveIn: target.availableFrom },
    lastMessage: "Friday at 5 pm works. Please call the caretaker when you arrive.",
    lastMessageAt: new Date(now - 3_600_000),
    unreadTenant: 1,
  });
  await Message.insertMany([
    { conversation: convo._id, sender: tenant._id, body: "Assalamu alaikum. Is the flat still available for next month? We are a family of 3.", createdAt: new Date(now - 5 * 3_600_000) },
    { conversation: convo._id, sender: landlords[0]._id, body: "Walaikum assalam. Yes, it is available. Would you like to visit?", createdAt: new Date(now - 4 * 3_600_000) },
    { conversation: convo._id, sender: tenant._id, body: "Yes please. Could we come on Friday afternoon?", createdAt: new Date(now - 2 * 3_600_000) },
    { conversation: convo._id, sender: landlords[0]._id, body: "Friday at 5 pm works. Please call the caretaker when you arrive.", createdAt: new Date(now - 3_600_000) },
  ]);

  await User.updateOne({ _id: tenant._id }, { $set: { favourites: listings.filter((l) => l.status === "live").slice(0, 4).map((l) => l._id) } });
  await SavedSearch.create({ user: tenant._id, label: "Family flats in Mohammadpur under ৳35,000", query: "area=mohammadpur&type=family_flat&maxRent=35000" });
  await Report.create({ listing: listings[12]._id, reporter: tenant._id, reason: "rented", details: "Called the owner, he said it was rented last week." });

  // Admin console demo: an owner who asks for money before a visit. The chat check flags the message
  // and the tenant reports the listing, so the flagged-message and scam-report queues have an item each.
  const suspect = listings.find((l) => l.status === "live" && String(l.owner) === String(landlords[2]._id) && l._id !== listings[12]._id);
  if (suspect) {
    const scamChat = await Conversation.create({
      listing: suspect._id,
      tenant: tenant._id,
      landlord: suspect.owner,
      lastMessage: "Send ৳5,000 booking fee by bKash first",
      lastMessageAt: new Date(now - 26 * 3_600_000),
    });
    await Message.insertMany([
      { conversation: scamChat._id, sender: tenant._id, body: "Hello, can I see the flat this Saturday?", createdAt: new Date(now - 27 * 3_600_000) },
      {
        conversation: scamChat._id,
        sender: suspect.owner,
        body: "Many people want it. Send 5,000 taka booking fee by bKash first, then I will show you the flat.",
        flagged: true,
        createdAt: new Date(now - 26 * 3_600_000),
      },
    ]);
    await Report.create({
      listing: suspect._id,
      reporter: tenant._id,
      reason: "scam",
      details: "Owner asked for a booking fee on bKash before showing the flat.",
      createdAt: new Date(now - 25 * 3_600_000),
    });
  }
  await Notification.insertMany([
    { user: tenant._id, audience: "tenant", kind: "message", title: "New message from Rahim Uddin", body: "Friday at 5 pm works.", link: `/messages/${convo._id}` },
    { user: tenant._id, audience: "tenant", kind: "saved_search", title: "New match for “Family flats in Mohammadpur”", body: listings[10].title, link: `/listings/${listings[10]._id}` },
  ]);

  await seedTrustDemo();
  await seedLifecycleDemo();
  await seedAgentDemo();
  return { users: LANDLORDS.length + 2, listings: listings.length, admin: admin.phone };
}

/* ------------------------------------------------------------------ */
/* An approved agent managing homes for two owners (development only)  */
/* Runs once, also on databases seeded before agents existed.          */
/* ------------------------------------------------------------------ */
const AGENT_PHONE = "+8801711000007";
const CLIENT_OWNERS = [
  { phone: "+8801711000010", name: "Abdul Karim" },
  { phone: "+8801711000011", name: "Rokeya Sultana" },
];

export async function seedAgentDemo() {
  if (await AgentProfile.estimatedDocumentCount()) return;
  const habib = await User.findOne({ phone: AGENT_PHONE });
  if (!habib) return;
  // Only homes nobody has contacted anyone about, so no existing chat or visit changes hands.
  const candidates = await Listing.find({ owner: habib._id, status: "live", agent: null }).sort({ createdAt: 1 }).lean();
  const homes: typeof candidates = [];
  for (const l of candidates) {
    if (homes.length === 4) break;
    const used = (await Conversation.exists({ listing: l._id })) || (await Viewing.exists({ listing: l._id })) || (await Agreement.exists({ listing: l._id }));
    if (!used) homes.push(l);
  }
  if (!homes.length) return;

  const owners = await Promise.all(
    CLIENT_OWNERS.map((o) =>
      User.findOneAndUpdate(
        { phone: o.phone },
        { $setOnInsert: { phone: o.phone, name: o.name, roles: ["tenant", "landlord"], activeRole: "landlord", phoneVerifiedAt: new Date() } },
        { upsert: true, returnDocument: "after" },
      ),
    ),
  );
  const approvedAt = new Date(Date.now() - 30 * 86_400_000);
  const fee = { type: "percent" as const, value: 50, payer: "tenant" as const, tenantPortion: 50 };
  habib.set("identity", { status: "verified", fullName: habib.name, dateOfBirth: "1985-03-11", nidLast4: "7730", documents: [], submittedAt: approvedAt, reviewedAt: approvedAt, note: "" });
  habib.set({ roles: ["tenant", "landlord", "agent"], activeRole: "agent", phoneVerifiedAt: habib.phoneVerifiedAt ?? approvedAt });
  await habib.save();
  await AgentProfile.create({
    user: habib._id,
    type: "agency",
    displayName: "Habib Properties",
    tradeLicenceNo: "TRAD/DNCC/012345/2024",
    areas: [...new Set(homes.map((h) => h.area))],
    defaultFee: fee,
    officeAddress: "House 12, Road 7, Dhanmondi, Dhaka",
    workingHours: "Saturday to Thursday, 10 am to 7 pm",
    about: "A family-run letting agency. We arrange visits, check tenants and prepare the agreement for owners who live away or have no time to do it.",
    approvedAt,
  });
  for (const [i, home] of homes.entries()) {
    const owner = owners[i % owners.length]!;
    const confirmedAt = home.publishedAt ?? approvedAt;
    await Listing.updateOne({ _id: home._id }, { $set: { owner: owner._id, agent: habib._id, agentFee: fee, "contact.phone": habib.phone } });
    await Mandate.create({ listing: home._id, agent: habib._id, owner: owner._id, ownerName: owner.name, status: "active", open: true, fee, requestedAt: [confirmedAt], confirmedAt });
  }
  console.log(`[seed] Added a demo agent managing ${homes.length} homes.`);
}

/* ------------------------------------------------------------------ */
/* Viewings, agreements and private reviews                            */
/* Runs once, also on databases seeded before these features existed. */
/* ------------------------------------------------------------------ */

const PAST_TENANTS = [
  { phone: "+8801711000008", name: "Arif Hasan" },
  { phone: "+8801711000009", name: "Mitu Rahman" },
];

/** Dhaka-time date + hour as a Date. `dayOffset` counts from today in Dhaka. */
function dhakaAt(dayOffset: number, hour: number) {
  const local = new Date(Date.now() + 6 * 3_600_000);
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() + dayOffset, hour - 6, 0));
}

export async function seedTrustDemo() {
  if ((await Agreement.estimatedDocumentCount()) > 0 || (await Review.estimatedDocumentCount()) > 0) return;
  const [rahim, nasrin, kamal, tanvir] = await Promise.all(
    [DEMO.landlord, LANDLORDS[1].phone, LANDLORDS[2].phone, DEMO.tenant].map((phone) => User.findOne({ phone }).lean()),
  );
  if (!rahim || !nasrin || !kamal || !tanvir) return;
  const [arif, mitu] = await Promise.all(
    PAST_TENANTS.map((t) => User.findOneAndUpdate({ phone: t.phone }, { $setOnInsert: { phone: t.phone, name: t.name, roles: ["tenant"] } }, { upsert: true, returnDocument: "after" }).lean()),
  );
  const listingOf = async (owner: unknown, statuses: string[]) =>
    Listing.findOne({ owner, status: { $in: statuses } }).sort({ createdAt: 1 }).lean();

  type U = { _id: unknown; name: string; phone: string };
  const executed = async (landlord: U, tenant: U, listing: NonNullable<Awaited<ReturnType<typeof listingOf>>>, startDate: string, termMonths: number) => {
    const terms = draftTerms({
      landlordName: landlord.name,
      landlordPhone: formatPhone(landlord.phone),
      tenantName: tenant.name,
      tenantPhone: formatPhone(tenant.phone),
      address: [listing.buildingName, listing.houseNo, listing.road, getArea(listing.area)?.name, "Dhaka"].filter(Boolean).join(", "),
      description: `${listing.bedrooms} bedrooms, ${listing.bathrooms} bathrooms`,
      rent: listing.rent,
      serviceCharge: listing.serviceCharge,
      advanceMonths: listing.advanceMonths,
      utilities: "Prepaid electricity meter; gas line. Paid by the Tenant.",
      startDate,
      termMonths,
      occupants: 3,
    });
    const start = new Date(`${startDate}T04:00:00Z`);
    const signedAt = (h: number) => new Date(start.getTime() - 5 * 86_400_000 + h * 3_600_000);
    const contentHash = hashTerms(terms);
    const number = `TLD-${startDate.slice(0, 4)}-${Math.random().toString(16).slice(2, 8).toUpperCase()}`;
    const signatures = [
      { party: "landlord" as const, user: landlord._id, name: landlord.name, phone: landlord.phone, signedAt: signedAt(0), ip: "", userAgent: "seed", contentHash, method: "sms_otp" },
      { party: "tenant" as const, user: tenant._id, name: tenant.name, phone: tenant.phone, signedAt: signedAt(2), ip: "", userAgent: "seed", contentHash, method: "sms_otp" },
    ];
    const seal = computeSeal({ number, listing: listing._id, landlord: landlord._id, tenant: tenant._id, contentHash, signatures });
    return Agreement.create({
      number,
      listing: listing._id,
      landlord: landlord._id,
      tenant: tenant._id,
      status: "executed",
      terms,
      contentHash,
      signatures,
      seal: { ...seal, at: signedAt(2) },
      events: [
        { at: signedAt(-48), by: landlord._id, action: "created" },
        { at: signedAt(-30), by: landlord._id, action: "sent" },
        { at: signedAt(-6), by: tenant._id, action: "accepted", note: `Content hash ${contentHash}` },
        { at: signedAt(0), by: landlord._id, action: "signed", note: "landlord" },
        { at: signedAt(2), by: tenant._id, action: "signed", note: "tenant" },
        { at: signedAt(2), by: null, action: "sealed", note: `Seal ${seal.hash}` },
      ],
    });
  };

  const review = async (agreement: { _id: unknown; terms?: { startDate?: string; termMonths?: number } | null }, reviewer: U, reviewee: U, revieweeRole: "tenant" | "landlord", area: string, rating: number, scores: Record<string, number>, comment: string) =>
    Review.create({ agreement: agreement._id, reviewer: reviewer._id, reviewee: reviewee._id, revieweeRole, rating, scores, comment, area, tenancyStart: agreement.terms?.startDate ?? "", tenancyMonths: agreement.terms?.termMonths ?? 0 });

  // Tanvir (demo tenant) rented from Nasrin and then Kamal. Their reviews are what Rahim can unlock.
  const nl = await listingOf(nasrin._id, ["rented", "live"]);
  const kl = await listingOf(kamal._id, ["rented", "live"]);
  if (nl) {
    const a = await executed(nasrin, tanvir, nl, "2024-01-01", 18);
    await review(a, nasrin, tanvir, "tenant", nl.area, 5, { payment: 5, care: 5, conduct: 5 }, "Paid rent on the 1st every month, usually by bank transfer. Left the flat clean and gave two months’ notice as agreed. I would happily rent to this family again.");
    await review(a, tanvir, nasrin, "landlord", nl.area, 4, { accuracy: 4, maintenance: 4, deposit: 5 }, "The flat was as shown. Repairs took a few days sometimes, but the deposit was returned in full within two weeks.");
  }
  if (kl) {
    const a = await executed(kamal, tanvir, kl, "2025-07-01", 12);
    await review(a, kamal, tanvir, "tenant", kl.area, 4, { payment: 4, care: 5, conduct: 5 }, "Good tenant. Rent was late once by about a week, but he told me in advance. No complaints from neighbours.");
  }

  // Rahim (demo landlord) had two previous tenants. Their reviews are what Tanvir can unlock.
  const rl = (await listingOf(rahim._id, ["rented"])) ?? (await listingOf(rahim._id, ["live"]));
  const pl = (await listingOf(rahim._id, ["paused"])) ?? rl;
  if (rl && arif) {
    const a = await executed(rahim, arif, rl, "2025-01-01", 12);
    await review(a, arif, rahim, "landlord", rl.area, 4, { accuracy: 5, maintenance: 4, deposit: 4 }, "Exactly like the photos. He fixed the water pump the same day. Deposit came back after about a month, with a deduction for repainting that we had agreed on.");
    await review(a, rahim, arif, "tenant", rl.area, 3, { payment: 3, care: 4, conduct: 4 }, "Polite, but rent was often a few days late.");
  }
  if (pl && mitu) {
    const a = await executed(rahim, mitu, pl, "2023-06-01", 12);
    await review(a, mitu, rahim, "landlord", pl.area, 5, { accuracy: 5, maintenance: 5, deposit: 5 }, "Very respectful owner. Always gave notice before visiting and returned the full advance on the day we moved out.");
  }

  // Viewings for the demo chat between Tanvir and Rahim: one request to answer, one confirmed visit.
  const convo = await Conversation.findOne({ tenant: tanvir._id, landlord: rahim._id });
  const target = convo ? await Listing.findById(convo.listing) : null;
  if (convo && target) {
    target.set("viewing", { days: [0, 1, 2, 3, 4, 5, 6], from: "10:00", to: "20:00", slotMinutes: 30 });
    await target.save();
    const visit = dhakaAt(1, 17);
    const second = dhakaAt(2, 19);
    await Viewing.insertMany([
      { listing: target._id, tenant: tanvir._id, landlord: rahim._id, conversation: convo._id, startsAt: visit, endsAt: new Date(visit.getTime() + 30 * 60_000), status: "requested", proposedBy: "tenant", note: "I’ll come with my wife." },
      { listing: target._id, tenant: tanvir._id, landlord: rahim._id, conversation: convo._id, startsAt: second, endsAt: new Date(second.getTime() + 30 * 60_000), status: "confirmed", proposedBy: "tenant", note: "Can we also see the kitchen and the balcony?" },
    ]);
  }
  console.log("[seed] Added demo agreements, private reviews and viewings.");
}

/* ------------------------------------------------------------------ */
/* Tenancies, verification and a viewing queue (development only)      */
/* Idempotent: safe on databases seeded before these features existed. */
/* ------------------------------------------------------------------ */
export async function seedLifecycleDemo() {
  // Every account here was created by logging in with a one-time code, or by the seed.
  await User.updateMany({ phoneVerifiedAt: null }, [{ $set: { phoneVerifiedAt: "$createdAt" } }], { updatePipeline: true });
  if (await Tenancy.estimatedDocumentCount()) return;

  const [rahim, tanvir, arif, mitu] = await Promise.all([DEMO.landlord, DEMO.tenant, PAST_TENANTS[0].phone, PAST_TENANTS[1].phone].map((phone) => User.findOne({ phone })));
  if (!rahim || !tanvir) return;
  if (tanvir.identity?.status !== "verified") {
    tanvir.set("identity", { status: "verified", fullName: tanvir.name, dateOfBirth: "1992-04-14", nidLast4: "4821", documents: [], submittedAt: new Date(Date.now() - 20 * 86_400_000), reviewedAt: new Date(Date.now() - 19 * 86_400_000), note: "" });
    await tanvir.save();
  }
  if (arif && arif.identity?.status === "none") {
    arif.set("identity", { status: "pending", fullName: arif.name, dateOfBirth: "1990-09-02", nidLast4: "1307", documents: [], submittedAt: new Date(), note: "" });
    await arif.save();
  }

  // A tenancy for every signed agreement. The demo tenant's latest one is still running, so "My home" has content.
  const today = new Date(Date.now() + 6 * 3_600_000).toISOString().slice(0, 10);
  const executed = await Agreement.find({ status: "executed" }).sort({ "terms.startDate": 1 }).lean();
  const tanvirLatest = executed.filter((a) => String(a.tenant) === String(tanvir._id)).at(-1);
  for (const a of executed) {
    const t = a.terms!;
    const endDate = tenancyEnd({ startDate: t.startDate, termMonths: t.termMonths });
    const current = a._id === tanvirLatest?._id || endDate > today;
    await Tenancy.create({
      agreement: a._id,
      listing: a.listing,
      landlord: a.landlord,
      tenant: a.tenant,
      status: current ? "active" : "ended",
      startDate: t.startDate,
      endDate,
      monthlyRent: t.monthlyRent,
      serviceCharge: t.serviceCharge,
      rentDueDay: t.rentDueDay,
      noticeMonths: t.noticeMonths,
      endedAt: current ? null : new Date(`${endDate}T06:00:00Z`),
      events: [{ at: new Date(`${t.startDate}T06:00:00Z`), by: null, action: "started", note: `Agreement ${a.number}` }],
    });
    if (current) await Listing.updateOne({ _id: a.listing }, { $set: { status: "rented", rentedAt: new Date(`${t.startDate}T06:00:00Z`) } });
  }

  // A queue for the home Tanvir is viewing: Arif asked first, Mitu after him.
  const convo = await Conversation.findOne({ tenant: tanvir._id, landlord: rahim._id });
  const target = convo ? await Listing.findById(convo.listing).select("owner status") : null;
  if (convo && target?.status === "live") {
    const mine = await Viewing.findOne({ listing: target._id, tenant: tanvir._id }).sort({ createdAt: 1 });
    const others = [
      { who: arif, day: 3, hour: 11, before: true },
      { who: mitu, day: 4, hour: 16, before: false },
    ];
    for (const o of others) {
      if (!o.who) continue;
      const c = await Conversation.findOneAndUpdate(
        { listing: target._id, tenant: o.who._id },
        { $setOnInsert: { listing: target._id, tenant: o.who._id, landlord: rahim._id, status: "contacted", lastMessage: "Requested a viewing", leadForm: { householdType: "family", members: 3 } } },
        { upsert: true, returnDocument: "after" },
      );
      const startsAt = dhakaAt(o.day, o.hour);
      const createdAt = mine ? new Date(mine.createdAt.getTime() + (o.before ? -3_600_000 : 3_600_000)) : new Date();
      await Viewing.collection.insertOne({
        listing: target._id,
        tenant: o.who._id,
        landlord: rahim._id,
        conversation: c!._id,
        startsAt,
        endsAt: new Date(startsAt.getTime() + 30 * 60_000),
        status: "requested",
        proposedBy: "tenant",
        note: "",
        reply: "",
        cancelledBy: null,
        createdAt,
        updatedAt: createdAt,
      });
    }
  }
  console.log("[seed] Added tenancies, verification marks and a viewing queue.");
}

export async function seedIfEmpty() {
  const count = await Listing.estimatedDocumentCount();
  if (count > 0) return null;
  const result = await seed();
  console.log(`[seed] Inserted ${result.listings} demo listings and ${result.users} users.`);
  return result;
}

/* ------------------------------------------------------------------ */
/**
 * Receipts for demo tenancies that have started: every month paid. For a running tenancy, this month's
 * payment is left waiting for the owner to confirm.
 */
export async function seedRentDemo() {
  if (await RentPayment.estimatedDocumentCount()) return;
  const today = new Date(Date.now() + 6 * 3_600_000).toISOString().slice(0, 10);
  const thisMonth = today.slice(0, 7);
  const tenancies = await Tenancy.find({ startDate: { $lte: today } }).sort({ startDate: 1 }).lean();
  const methods = ["bkash", "bkash", "cash", "bank", "nagad"] as const;
  for (const t of tenancies) {
    const [y, m] = t.startDate.split("-").map(Number);
    // An ended tenancy pays up to the month before it ended (the end date is the first day after the term).
    const stop = t.status === "ended" ? t.notice?.moveOutDate || t.endDate : "";
    const lastPeriod = stop ? (stop.slice(8) === "01" ? new Date(Date.UTC(Number(stop.slice(0, 4)), Number(stop.slice(5, 7)) - 2, 1)).toISOString().slice(0, 7) : stop.slice(0, 7)) : thisMonth;
    for (let i = 0; i < 36; i++) {
      const d = new Date(Date.UTC(y, m - 1 + i, 1));
      const period = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
      if (period > thisMonth || period > lastPeriod) break;
      const day = String(Math.min(t.rentDueDay, 28) - (i % 3)).padStart(2, "0");
      const paidOn = period === thisMonth ? today : `${period}-${Number(day) < 1 ? "01" : day}`;
      const method = methods[i % methods.length];
      const reference = method === "bkash" || method === "nagad" ? `${method === "bkash" ? "B" : "N"}${Math.random().toString(36).slice(2, 11).toUpperCase()}` : method === "bank" ? `TRF${100000 + i}` : "";
      const current = period === thisMonth && t.status !== "ended";
      if (current && today.slice(8) < String(Math.min(t.rentDueDay, 28)).padStart(2, "0")) break; // not due yet
      let receiptNo = "";
      if (!current) {
        const c = await Counter.findOneAndUpdate({ key: `receipt:${t.landlord}:${paidOn.slice(0, 4)}` }, { $inc: { seq: 1 } }, { upsert: true, returnDocument: "after" }).lean();
        receiptNo = `${paidOn.slice(0, 4)}/${String(c?.seq ?? 1).padStart(4, "0")}`;
      }
      await RentPayment.create({
        tenancy: t._id,
        landlord: t.landlord,
        tenant: t.tenant,
        period,
        rent: t.monthlyRent,
        serviceCharge: t.serviceCharge ?? 0,
        amount: t.monthlyRent + (t.serviceCharge ?? 0),
        method: current ? "bkash" : method,
        reference: current ? "BK7Q2M9XLA" : reference,
        paidOn,
        status: current ? "reported" : "confirmed",
        reportedBy: current ? "tenant" : "landlord",
        receiptNo,
        confirmedAt: current ? null : new Date(`${paidOn}T10:00:00Z`),
      });
    }
  }
}
