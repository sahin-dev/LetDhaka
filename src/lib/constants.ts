export const UNIT_TYPES = {
  family_flat: "Family flat",
  bachelor_flat: "Bachelor flat",
  sublet: "Sublet room",
  seat: "Seat / Mess",
  hostel: "Hostel",
  office: "Office space",
  shop: "Shop",
} as const;
export type UnitType = keyof typeof UNIT_TYPES;
export const UNIT_TYPE_KEYS = Object.keys(UNIT_TYPES) as UnitType[];

export const ELIGIBILITY = {
  family: "Family",
  couple: "Couple",
  bachelor_male: "Bachelor (male)",
  bachelor_female: "Bachelor (female)",
  student: "Student",
  working_women: "Working women",
} as const;
export type Eligibility = keyof typeof ELIGIBILITY;
export const ELIGIBILITY_KEYS = Object.keys(ELIGIBILITY) as Eligibility[];

export const FACILITIES = {
  lift: "Lift",
  generator: "Generator",
  gas_line: "Gas line",
  car_parking: "Car parking",
  bike_parking: "Bike parking",
  security_guard: "Security guard",
  cctv: "CCTV",
  rooftop: "Rooftop access",
  ips: "IPS backup",
  wasa_water: "WASA water",
  intercom: "Intercom",
  fire_exit: "Fire exit",
  wheelchair: "Wheelchair access",
} as const;
export type Facility = keyof typeof FACILITIES;
export const FACILITY_KEYS = Object.keys(FACILITIES) as Facility[];

export const FURNISHING = {
  unfurnished: "Unfurnished",
  semi: "Semi-furnished",
  furnished: "Furnished",
} as const;
export type Furnishing = keyof typeof FURNISHING;

export const GAS = { line: "Gas line", cylinder: "Cylinder", none: "No gas" } as const;
export const ELECTRICITY = { prepaid: "Prepaid meter", postpaid: "Postpaid meter", included: "Included in rent" } as const;

export const LISTING_STATUS = {
  awaiting_owner: "Waiting for owner",
  pending: "In review",
  live: "Live",
  paused: "Paused",
  rented: "Rented",
  expired: "Expired",
  rejected: "Rejected",
} as const;
export type ListingStatus = keyof typeof LISTING_STATUS;

export const LEAD_STATUS = {
  new: "New",
  contacted: "Contacted",
  visit: "Visit scheduled",
  selected: "Selected",
  rejected: "Not a fit",
} as const;
export type LeadStatus = keyof typeof LEAD_STATUS;

export const REPORT_REASONS = {
  rented: "Already rented",
  wrong_price: "Wrong price or details",
  fake_photos: "Fake or misleading photos",
  broker: "Broker posing as owner",
  overcharge: "Agent charged more than shown",
  unauthorised: "Agent not authorised by the owner",
  scam: "Scam or asks for money before visit",
  discriminatory: "Discriminatory content",
  other: "Something else",
} as const;
export type ReportReason = keyof typeof REPORT_REASONS;
/** Reasons that only make sense for a listing with, or without, an agent. */
export const AGENT_ONLY_REASONS: ReportReason[] = ["overcharge", "unauthorised"];
export const OWNER_ONLY_REASONS: ReportReason[] = ["broker"];

export const LISTING_LIFETIME_DAYS = 30;
export const FREE_LISTING_LIMIT = 3;
export const PHONE_REVEALS_PER_DAY = 20;

/** Words that suggest advance-fee scams; listings with them go to manual review. */
export const SCAM_PATTERNS = [
  /advance\s+(first|before)/i,
  /pay\s+(before|first).*visit/i,
  /bkash\s+(first|before)/i,
  /token\s+money/i,
  /booking\s+fee/i,
];

/* ---------------- Viewings ---------------- */
export const VIEWING_STATUS = {
  requested: "Awaiting reply",
  confirmed: "Confirmed",
  declined: "Declined",
  cancelled: "Cancelled",
  completed: "Completed",
} as const;
export type ViewingStatus = keyof typeof VIEWING_STATUS;

export const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
/** Days ahead a tenant can book, and the minimum notice an owner gets. */
export const VIEWING_BOOKING_DAYS = 14;
export const VIEWING_MIN_NOTICE_HOURS = 2;
export const VIEWING_MAX_OPEN_PER_LISTING = 2;

/* ---------------- Agreements ---------------- */
export const AGREEMENT_STATUS = {
  draft: "Draft",
  sent: "Waiting for tenant",
  changes_requested: "Changes requested",
  signing: "Ready to sign",
  executed: "Signed by both",
  cancelled: "Cancelled",
} as const;
export type AgreementStatus = keyof typeof AGREEMENT_STATUS;
/** Statuses in which the agreement text can no longer change. */
export const AGREEMENT_LOCKED: AgreementStatus[] = ["signing", "executed"];

/* ---------------- Reviews ---------------- */
export const REVIEW_CRITERIA = {
  tenant: { payment: "Paid rent on time", care: "Took care of the home", conduct: "Respectful and easy to deal with" },
  landlord: { accuracy: "Home matched the listing", maintenance: "Fixed problems promptly", deposit: "Fair with deposit and privacy" },
} as const;
export type ReviewRole = keyof typeof REVIEW_CRITERIA;

/* ---------------- Subscriptions ---------------- */
export const PLANS = {
  landlord_plus: {
    name: "ToLet Plus for owners",
    price: 499,
    days: 30,
    audience: "landlord",
    perks: [
      "See what previous landlords said about tenants who contact you",
      "Ratings for rent payment, care of the home and conduct",
      "Only for tenants who enquire, book a viewing or sign with you",
    ],
  },
  tenant_plus: {
    name: "ToLet Plus for tenants",
    price: 199,
    days: 30,
    audience: "tenant",
    perks: [
      "See what previous tenants said about an owner before you visit",
      "Ratings for listing accuracy, repairs and deposit fairness",
      "Every review comes from a signed tenancy on ToLet Dhaka",
    ],
  },
} as const;
export type PlanKey = keyof typeof PLANS;

/* ---------------- Tenancies ---------------- */
export const TENANCY_STATUS = {
  active: "Active",
  notice: "Notice given",
  ended: "Ended",
} as const;
export type TenancyStatus = keyof typeof TENANCY_STATUS;

/* ---------------- Identity verification ---------------- */
export const IDENTITY_STATUS = {
  none: "Not verified",
  pending: "Under review",
  verified: "ID verified",
  rejected: "Not accepted",
} as const;
export type IdentityStatus = keyof typeof IDENTITY_STATUS;

/* ---------------- Rent payments and receipts ---------------- */
export const PAYMENT_METHODS = {
  cash: "Cash",
  bkash: "bKash",
  nagad: "Nagad",
  rocket: "Rocket",
  bank: "Bank transfer",
  cheque: "Cheque",
} as const;
export type PaymentMethod = keyof typeof PAYMENT_METHODS;
export const PAYMENT_METHODS_BN: Record<PaymentMethod, string> = {
  cash: "হাতে নগদ",
  bkash: "বিকাশ",
  nagad: "নগদ (মোবাইল)",
  rocket: "রকেট",
  bank: "ব্যাংক ট্রান্সফার",
  cheque: "চেক",
};
/** Methods that come with a transaction or cheque number worth recording. */
export const PAYMENT_NEEDS_REF: PaymentMethod[] = ["bkash", "nagad", "rocket", "bank", "cheque"];

export const RENT_PAYMENT_STATUS = {
  reported: "Waiting for owner",
  confirmed: "Received",
  rejected: "Not received",
} as const;
export type RentPaymentStatus = keyof typeof RENT_PAYMENT_STATUS;

export const MARITAL_STATUS = { single: "Single", married: "Married", widowed: "Widowed", divorced: "Divorced" } as const;
export type MaritalStatus = keyof typeof MARITAL_STATUS;

/* ---------------- Admin console ---------------- */
/** Response targets for each moderation queue, in hours from when the item arrived. */
export const ADMIN_SLA_HOURS = { review: 4, reports: 24, scamReports: 4, identity: 48, messages: 24, agents: 72, disputes: 72 } as const;

/** Every recorded admin decision. The audit log stores the key; the console shows the label. */
export const ADMIN_ACTIONS = {
  "listing.approve": "Approved listing",
  "listing.reject": "Rejected listing",
  "listing.pause": "Paused listing",
  "listing.takedown": "Took down listing",
  "listing.reinstate": "Reinstated listing",
  "report.dismiss": "Dismissed reports",
  "report.pause": "Paused listing after reports",
  "report.remove": "Removed listing after reports",
  "identity.approve": "Verified National ID",
  "identity.reject": "Rejected National ID",
  "identity.reveal": "Viewed NID number",
  "user.suspend": "Suspended account",
  "user.reinstate": "Restored account",
  "message.clear": "Cleared flagged message",
  "message.suspend": "Suspended sender of flagged message",
  "review.hide": "Hid review",
  "review.publish": "Restored review",
  "agent.approve": "Approved agent",
  "agent.info": "Asked agent applicant for more",
  "agent.reject": "Rejected agent application",
  "agent.areas": "Changed agent areas",
  "agent.suspend": "Suspended agent",
  "agent.revoke": "Revoked agent",
  "agent.reinstate": "Restored agent",
  "settlement.resolve": "Decided charge dispute",
} as const;
export type AdminActionKey = keyof typeof ADMIN_ACTIONS;
export const ADMIN_TARGETS = ["listing", "user", "message", "review", "agent", "settlement"] as const;
export type AdminTarget = (typeof ADMIN_TARGETS)[number];

/* ---------------- Agents ---------------- */
export const AGENT_TYPES = { individual: "Individual agent", agency: "Agency" } as const;
export type AgentType = keyof typeof AGENT_TYPES;
export const AGENT_APPLICATION_STATUS = {
  pending: "Under review",
  info_requested: "More information needed",
  approved: "Approved",
  rejected: "Not approved",
  withdrawn: "Withdrawn",
} as const;
export type AgentApplicationStatus = keyof typeof AGENT_APPLICATION_STATUS;
export const AGENT_STATUS = { active: "Active", suspended: "Suspended", revoked: "Revoked" } as const;
export type AgentStatus = keyof typeof AGENT_STATUS;
export const AGENT_MAX_AREAS = 5;
export const AGENT_REAPPLY_DAYS = 30;
/** A map pin further than this from the chosen area's centre goes to manual review. */
export const AGENT_PIN_KM = 3;
/** Confirmation requests: how many an agent may send, and one owner number may receive, per day. */
export const MANDATE_SMS_PER_AGENT = 30;
export const MANDATE_SMS_PER_OWNER = 3;

export const MANDATE_STATUS = {
  pending: "Waiting for owner",
  active: "Confirmed by owner",
  declined: "Declined by owner",
  ended: "Ended",
} as const;
export type MandateStatus = keyof typeof MANDATE_STATUS;

export const SETTLEMENT_STATUS = {
  due: "Due",
  part_paid: "Partly paid",
  paid: "Paid",
  disputed: "Disputed",
  waived: "Waived",
  void: "Void",
} as const;
export type SettlementStatus = keyof typeof SETTLEMENT_STATUS;
export const SETTLEMENT_PAYMENT_STATUS = { reported: "Waiting for agent", confirmed: "Received", rejected: "Not received" } as const;
