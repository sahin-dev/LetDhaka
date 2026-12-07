import mongoose, { Schema, type InferSchemaType, type Model, Types } from "mongoose";
import {
  ADMIN_ACTIONS,
  ADMIN_TARGETS,
  AGENT_APPLICATION_STATUS,
  AGENT_STATUS,
  AGENT_TYPES,
  MANDATE_STATUS,
  SETTLEMENT_PAYMENT_STATUS,
  SETTLEMENT_STATUS,
  AGREEMENT_LOCKED,
  AGREEMENT_STATUS,
  ELIGIBILITY_KEYS,
  PLANS,
  VIEWING_STATUS,
  FACILITY_KEYS,
  IDENTITY_STATUS,
  LEAD_STATUS,
  TENANCY_STATUS,
  PAYMENT_METHODS,
  RENT_PAYMENT_STATUS,
  LISTING_STATUS,
  REPORT_REASONS,
  UNIT_TYPE_KEYS,
} from "./constants";

function model<T>(name: string, schema: Schema<T>): Model<T> {
  // In development, hot reload re-runs this file: rebuild the model so schema changes apply without a restart.
  if (process.env.NODE_ENV !== "production" && mongoose.models[name]) mongoose.deleteModel(name);
  return (mongoose.models[name] as Model<T>) ?? mongoose.model<T>(name, schema);
}

/* ---------------- Agent charge (used by agent profiles, listings, chats and settlements) ---------------- */
const feeSchema = new Schema(
  {
    type: { type: String, enum: ["fixed", "percent"], required: true },
    value: { type: Number, required: true, min: 0 },
    payer: { type: String, enum: ["tenant", "owner", "split"], default: "tenant" },
    tenantPortion: { type: Number, default: 50 },
  },
  { _id: false },
);
const fee = () => ({ type: feeSchema, default: null });

/* ---------------- User ---------------- */
const userSchema = new Schema(
  {
    phone: { type: String, required: true, unique: true },
    name: { type: String, default: "" },
    // "agent" is present only while ToLet Dhaka has the person approved as an agent (lib/agents.ts).
    roles: { type: [String], enum: ["tenant", "landlord", "agent", "admin"], default: ["tenant"] },
    // The account the person is working in (lib/account-mode.ts). Admins ignore it: they are admin-only.
    activeRole: { type: String, enum: ["tenant", "landlord", "agent"], default: "tenant" },
    // Set when an owner declines an agent's request and asks not to receive any more.
    agentRequestsBlocked: { type: Boolean, default: false },
    status: { type: String, enum: ["active", "suspended"], default: "active", index: true },
    // Why and by whom the account was suspended. A suspended user cannot sign in (lib/auth.ts).
    suspension: {
      reason: { type: String, default: "" },
      at: { type: Date, default: null },
      by: { type: Schema.Types.ObjectId, ref: "User", default: null },
    },
    preferences: {
      householdType: { type: String, enum: [...ELIGIBILITY_KEYS, null], default: null },
      budgetMin: { type: Number, default: null },
      budgetMax: { type: Number, default: null },
      areas: { type: [String], default: [] },
      workArea: { type: String, default: null },
      unitTypes: { type: [String], default: [] },
      bedrooms: { type: Number, default: null },
      mustHaves: { type: [String], default: [] },
      moveIn: { type: Date, default: null },
      completed: { type: Boolean, default: false },
    },
    favourites: { type: [Schema.Types.ObjectId], ref: "Listing", default: [] },
    phoneReveals: { type: [{ listing: Schema.Types.ObjectId, at: Date }], default: [] },
    lastSeenAt: { type: Date, default: Date.now },
    // Set the first time the person proves they own the number with a one-time code.
    phoneVerifiedAt: { type: Date, default: null },
    // National ID check, reviewed by an admin. The NID number is stored encrypted (lib/identity.ts).
    identity: {
      status: { type: String, enum: Object.keys(IDENTITY_STATUS), default: "none" },
      fullName: { type: String, default: "" },
      dateOfBirth: { type: String, default: "" }, // YYYY-MM-DD
      nidLast4: { type: String, default: "" },
      nidEncrypted: { type: String, default: "", select: false },
      documents: { type: [String], default: [] }, // private media ids: front, back, selfie
      submittedAt: { type: Date, default: null },
      reviewedAt: { type: Date, default: null },
      reviewedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
      note: { type: String, default: "" },
    },
  },
  { timestamps: true },
);
export type UserDoc = InferSchemaType<typeof userSchema> & { _id: Types.ObjectId };
export const User = model("User", userSchema);

/* ---------------- OTP ---------------- */
const otpSchema = new Schema(
  {
    phone: { type: String, required: true, index: true },
    codeHash: { type: String, required: true },
    attempts: { type: Number, default: 0 },
    expiresAt: { type: Date, required: true },
    usedAt: { type: Date, default: null },
    // "login", or "agreement:<id>" for the code that confirms a signature.
    purpose: { type: String, default: "login" },
  },
  { timestamps: true },
);
// Records disappear an hour after creation; that window is also the rate-limit window.
otpSchema.index({ createdAt: 1 }, { expireAfterSeconds: 3600 });
export const Otp = model("Otp", otpSchema);

/** Fixed-window request counters (see lib/rate-limit). Kept in the database so every server instance shares them. */
const rateLimitSchema = new Schema({
  key: { type: String, required: true, unique: true },
  count: { type: Number, default: 0 },
  expiresAt: { type: Date, required: true },
});
rateLimitSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
export const RateLimit = model("RateLimit", rateLimitSchema);

/* ---------------- Listing ---------------- */
const listingSchema = new Schema(
  {
    // The person with the right to let the home. Where an agent manages it, `agent` is set and
    // the agent handles everything day to day (lib/roles-on-record.ts).
    owner: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    agent: { type: Schema.Types.ObjectId, ref: "User", default: null, index: true },
    agentFee: fee(),
    status: { type: String, enum: Object.keys(LISTING_STATUS), default: "pending", index: true },
    title: { type: String, required: true, maxlength: 120 },
    description: { type: String, default: "", maxlength: 3000 },
    type: { type: String, enum: UNIT_TYPE_KEYS, required: true },

    // Location
    area: { type: String, required: true, index: true },
    buildingName: { type: String, default: "" },
    landmark: { type: String, default: "" }, // "behind Gulshan 2 DCC market": how Dhaka addresses are found
    houseNo: { type: String, default: "" }, // private until contact
    road: { type: String, default: "" },
    block: { type: String, default: "" },
    location: {
      type: { type: String, enum: ["Point"], default: "Point" },
      coordinates: { type: [Number], required: true }, // [lng, lat]
    },

    // Unit
    bedrooms: { type: Number, default: 0 },
    bathrooms: { type: Number, default: 1 },
    balconies: { type: Number, default: 0 },
    sizeSqft: { type: Number, default: null },
    floor: { type: Number, default: null },
    totalFloors: { type: Number, default: null },
    furnishing: { type: String, enum: ["unfurnished", "semi", "furnished"], default: "unfurnished" },

    // Pricing (BDT)
    rent: { type: Number, required: true, min: 0 },
    advanceMonths: { type: Number, default: 2 },
    serviceCharge: { type: Number, default: 0 },
    utilityEstimate: { type: Number, default: 0 },
    gas: { type: String, enum: ["line", "cylinder", "none"], default: "line" },
    electricity: { type: String, enum: ["prepaid", "postpaid", "included"], default: "prepaid" },
    negotiable: { type: Boolean, default: false },
    totalMonthlyCost: { type: Number, required: true, index: true },

    // Rules
    availableFrom: { type: Date, required: true },
    minStayMonths: { type: Number, default: 6 },
    eligibility: { type: [String], enum: ELIGIBILITY_KEYS, default: [] },
    petsAllowed: { type: Boolean, default: false },
    facilities: { type: [String], enum: FACILITY_KEYS, default: [] },

    images: {
      type: [{ url: { type: String, required: true }, hash: { type: String, default: "" } }],
      default: [],
    },

    contact: {
      allowCall: { type: Boolean, default: true },
      callFrom: { type: String, default: "09:00" },
      callTo: { type: String, default: "21:00" },
      phone: { type: String, default: "" },
    },

    // When tenants can book visits. Times are Dhaka local time (UTC+6).
    viewing: {
      days: { type: [Number], default: [0, 1, 2, 3, 4, 5, 6] }, // 0 = Sunday
      from: { type: String, default: "10:00" },
      to: { type: String, default: "19:00" },
      slotMinutes: { type: Number, default: 30 },
    },

    moderation: {
      flags: { type: [String], default: [] },
      note: { type: String, default: "" },
      reviewedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
      reviewedAt: { type: Date, default: null },
      // Set when ToLet Dhaka took the listing off the market. The owner cannot resume a held listing;
      // editing it sends it back to the review queue. "suspension" holds lift when the account is restored,
      // "agent" holds when the agent is restored or gets the area back; "mandate" means the owner said no.
      hold: { type: String, enum: ["admin", "suspension", "agent", "mandate", null], default: null },
    },

    stats: {
      views: { type: Number, default: 0 },
      saves: { type: Number, default: 0 },
      leads: { type: Number, default: 0 },
      phoneReveals: { type: Number, default: 0 },
    },
    qualityScore: { type: Number, default: 0 },
    publishedAt: { type: Date, default: null },
    expiresAt: { type: Date, default: null, index: true },
    confirmedAt: { type: Date, default: null },
    rentedAt: { type: Date, default: null },
  },
  { timestamps: true },
);
listingSchema.index({ location: "2dsphere" });
listingSchema.index({ status: 1, area: 1, totalMonthlyCost: 1 });
listingSchema.index(
  { title: "text", description: "text", road: "text", buildingName: "text" },
  { default_language: "none", weights: { title: 5, road: 2, buildingName: 2, description: 1 } },
);
export type ListingDoc = InferSchemaType<typeof listingSchema> & { _id: Types.ObjectId; createdAt: Date; updatedAt: Date };
export const Listing = model("Listing", listingSchema);

/* ---------------- Conversation (lead) + Message ---------------- */
const conversationSchema = new Schema(
  {
    listing: { type: Schema.Types.ObjectId, ref: "Listing", required: true },
    tenant: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    // The legal owner. With an agent, the chat is between tenant and agent and the owner cannot read it.
    landlord: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    agent: { type: Schema.Types.ObjectId, ref: "User", default: null, index: true },
    // The charge the tenant was shown when they first got in touch. Later changes do not affect them.
    feeQuote: fee(),
    // The handler's private note about this lead.
    note: { type: String, default: "", maxlength: 500 },
    status: { type: String, enum: Object.keys(LEAD_STATUS), default: "new" },
    leadForm: {
      householdType: { type: String, default: "" },
      members: { type: Number, default: null },
      occupation: { type: String, default: "" },
      moveIn: { type: Date, default: null },
    },
    lastMessage: { type: String, default: "" },
    lastMessageAt: { type: Date, default: Date.now, index: true },
    unreadTenant: { type: Number, default: 0 },
    unreadLandlord: { type: Number, default: 0 },
  },
  { timestamps: true },
);
// One chat per tenant per listing per agent: a tenant who dealt with an agent gets a fresh chat if the owner takes over.
conversationSchema.index({ listing: 1, tenant: 1, agent: 1 }, { unique: true });
export const Conversation = model("Conversation", conversationSchema);

const messageSchema = new Schema(
  {
    conversation: { type: Schema.Types.ObjectId, ref: "Conversation", required: true, index: true },
    sender: { type: Schema.Types.ObjectId, ref: "User", required: true },
    body: { type: String, required: true, maxlength: 2000 },
    flagged: { type: Boolean, default: false },
    // "contact": a phone number typed in a chat with an agent. Reviewed by admins, not shown as a warning.
    flagReason: { type: String, enum: ["scam", "contact"], default: "scam" },
    // "system" messages record events (viewing booked, agreement signed) inside the chat.
    kind: { type: String, enum: ["text", "system"], default: "text" },
    // Admin decision on a flagged message: "cleared" (false alarm) or "confirmed" (the sender was suspended).
    flagReview: {
      at: { type: Date, default: null },
      by: { type: Schema.Types.ObjectId, ref: "User", default: null },
      outcome: { type: String, enum: ["cleared", "confirmed", null], default: null },
    },
  },
  { timestamps: true },
);
messageSchema.index({ flagged: 1, "flagReview.at": 1, createdAt: 1 }, { partialFilterExpression: { flagged: true } });
export const Message = model("Message", messageSchema);

/* ---------------- Report ---------------- */
const reportSchema = new Schema(
  {
    listing: { type: Schema.Types.ObjectId, ref: "Listing", required: true, index: true },
    reporter: { type: Schema.Types.ObjectId, ref: "User", required: true },
    reason: { type: String, enum: Object.keys(REPORT_REASONS), required: true },
    details: { type: String, default: "", maxlength: 1000 },
    status: { type: String, enum: ["open", "actioned", "dismissed"], default: "open", index: true },
    resolution: { type: String, default: "" },
    reviewedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
    reviewedAt: { type: Date, default: null },
  },
  { timestamps: true },
);
reportSchema.index({ listing: 1, reporter: 1 }, { unique: true });
export const Report = model("Report", reportSchema);

/* ---------------- Saved search + Notification ---------------- */
const savedSearchSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    label: { type: String, required: true },
    query: { type: String, required: true }, // URL query string of /search
  },
  { timestamps: true },
);
export const SavedSearch = model("SavedSearch", savedSearchSchema);

const notificationSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    kind: { type: String, required: true },
    title: { type: String, required: true },
    body: { type: String, default: "" },
    link: { type: String, default: "" },
    // Which of the person's accounts it belongs to: shown only while they work in that account.
    audience: { type: String, enum: ["tenant", "landlord", "agent", "any"], default: "any" },
    readAt: { type: Date, default: null },
  },
  { timestamps: true },
);
notificationSchema.index({ user: 1, audience: 1, createdAt: -1 });
export const Notification = model("Notification", notificationSchema);

/* ---------------- Viewing (a visit to the home) ---------------- */
const viewingSchema = new Schema(
  {
    listing: { type: Schema.Types.ObjectId, ref: "Listing", required: true, index: true },
    tenant: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    landlord: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    agent: { type: Schema.Types.ObjectId, ref: "User", default: null, index: true },
    conversation: { type: Schema.Types.ObjectId, ref: "Conversation", required: true },
    startsAt: { type: Date, required: true },
    endsAt: { type: Date, required: true },
    status: { type: String, enum: Object.keys(VIEWING_STATUS), default: "requested", index: true },
    // Who suggested the current time. The other party has to accept it.
    proposedBy: { type: String, enum: ["tenant", "landlord"], default: "tenant" },
    note: { type: String, default: "", maxlength: 500 },
    reply: { type: String, default: "", maxlength: 500 },
    cancelledBy: { type: String, enum: ["tenant", "landlord", null], default: null },
  },
  { timestamps: true },
);
viewingSchema.index({ listing: 1, startsAt: 1 });
export type ViewingDoc = InferSchemaType<typeof viewingSchema> & { _id: Types.ObjectId; createdAt: Date; updatedAt: Date };
export const Viewing = model("Viewing", viewingSchema);

/* ---------------- Subscription ---------------- */
const subscriptionSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    plan: { type: String, enum: Object.keys(PLANS), required: true },
    status: { type: String, enum: ["active", "cancelled"], default: "active" },
    startsAt: { type: Date, required: true },
    endsAt: { type: Date, required: true, index: true },
    amount: { type: Number, required: true },
    currency: { type: String, default: "BDT" },
    provider: { type: String, required: true }, // "demo", "sslcommerz", "bkash"…
    paymentRef: { type: String, default: "" },
  },
  { timestamps: true },
);
export const Subscription = model("Subscription", subscriptionSchema);

/* ---------------- Rental agreement ---------------- */
const signatureSchema = new Schema(
  {
    party: { type: String, enum: ["landlord", "tenant"], required: true },
    user: { type: Schema.Types.ObjectId, ref: "User", required: true },
    name: { type: String, required: true },
    phone: { type: String, required: true },
    signedAt: { type: Date, required: true },
    ip: { type: String, default: "" },
    userAgent: { type: String, default: "" },
    contentHash: { type: String, required: true }, // the text this person signed
    method: { type: String, default: "sms_otp" },
  },
  { _id: false },
);

/* The agent and charge, written into the agreement text itself so both signatures cover them. */
const agreementAgentSchema = new Schema(
  {
    name: { type: String, required: true },
    phone: { type: String, required: true },
    feeType: { type: String, enum: ["fixed", "percent"], required: true },
    feeValue: { type: Number, required: true },
    payer: { type: String, enum: ["tenant", "owner", "split"], required: true },
    tenantPortion: { type: Number, default: 50 },
    capPercent: { type: Number, required: true },
  },
  { _id: false },
);

const agreementSchema = new Schema(
  {
    number: { type: String, required: true, unique: true },
    listing: { type: Schema.Types.ObjectId, ref: "Listing", required: true },
    landlord: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    agent: { type: Schema.Types.ObjectId, ref: "User", default: null, index: true },
    // Empty while the owner prepares a draft in advance; required before sending.
    tenant: { type: Schema.Types.ObjectId, ref: "User", default: null, index: true },
    conversation: { type: Schema.Types.ObjectId, ref: "Conversation", default: null },
    status: { type: String, enum: Object.keys(AGREEMENT_STATUS), default: "draft", index: true },
    revision: { type: Number, default: 1 },
    terms: {
      landlordName: { type: String, default: "" },
      landlordPhone: { type: String, default: "" },
      tenantName: { type: String, default: "" },
      tenantPhone: { type: String, default: "" },
      propertyAddress: { type: String, default: "" },
      propertyDescription: { type: String, default: "" },
      monthlyRent: { type: Number, default: 0 },
      serviceCharge: { type: Number, default: 0 },
      securityDeposit: { type: Number, default: 0 },
      utilities: { type: String, default: "" },
      startDate: { type: String, default: "" }, // YYYY-MM-DD
      termMonths: { type: Number, default: 12 },
      rentDueDay: { type: Number, default: 5 },
      noticeMonths: { type: Number, default: 2 },
      occupants: { type: Number, default: null },
      clauses: { type: [String], default: [] },
      specialTerms: { type: String, default: "" },
      agent: { type: agreementAgentSchema, default: undefined },
    },
    changeRequest: { note: { type: String, default: "" }, at: { type: Date, default: null } },
    contentHash: { type: String, default: "" }, // SHA-256 of the terms, fixed when the tenant accepts
    signatures: { type: [signatureSchema], default: [] },
    seal: {
      hash: { type: String, default: "" },
      hmac: { type: String, default: "" },
      at: { type: Date, default: null },
    },
    events: {
      type: [
        {
          at: { type: Date, required: true },
          by: { type: Schema.Types.ObjectId, ref: "User", default: null },
          action: { type: String, required: true },
          note: { type: String, default: "" },
          _id: false,
        },
      ],
      default: [],
    },
  },
  { timestamps: true },
);

/*
 * Tamper protection, layer 1: once the tenant has accepted the text, the application cannot change it.
 * Layer 2 is the content hash + HMAC seal in lib/agreements.ts, which detects edits made outside the app.
 */
const PROTECTED = ["terms", "contentHash", "seal", "signatures", "number", "listing", "landlord", "tenant", "agent"];
agreementSchema.post("init", function () {
  this.$locals.lockedAtLoad = AGREEMENT_LOCKED.includes(this.status as never);
  this.$locals.executedAtLoad = this.status === "executed";
});
agreementSchema.pre("save", function () {
  if (this.isNew) return;
  if (this.$locals.lockedAtLoad && this.isModified("terms")) {
    throw new Error("This agreement has been accepted and its terms can no longer change.");
  }
  if (this.$locals.executedAtLoad && PROTECTED.some((k) => this.isModified(k))) {
    throw new Error("A signed agreement cannot be modified.");
  }
});
function touchesProtected(update: unknown): boolean {
  if (!update || typeof update !== "object") return false;
  return Object.entries(update as Record<string, unknown>).some(([k, v]) =>
    k.startsWith("$") ? touchesProtected(v) : PROTECTED.some((p) => k === p || k.startsWith(`${p}.`)),
  );
}
agreementSchema.pre(["updateOne", "updateMany", "findOneAndUpdate", "replaceOne"], function () {
  if (touchesProtected(this.getUpdate())) {
    throw new Error("Agreement content can only change through the agreement workflow.");
  }
});
export type AgreementDoc = InferSchemaType<typeof agreementSchema> & { _id: Types.ObjectId; createdAt: Date; updatedAt: Date };
export const Agreement = model("Agreement", agreementSchema);

/* ---------------- Review (double-blind: never shown to the person reviewed) ---------------- */
const reviewSchema = new Schema(
  {
    agreement: { type: Schema.Types.ObjectId, ref: "Agreement", required: true },
    reviewer: { type: Schema.Types.ObjectId, ref: "User", required: true },
    reviewee: { type: Schema.Types.ObjectId, ref: "User", required: true },
    revieweeRole: { type: String, enum: ["tenant", "landlord"], required: true },
    rating: { type: Number, min: 1, max: 5, required: true },
    scores: { type: Map, of: Number, default: {} },
    comment: { type: String, default: "", maxlength: 1500 },
    area: { type: String, default: "" },
    tenancyStart: { type: String, default: "" },
    tenancyMonths: { type: Number, default: 0 },
    status: { type: String, enum: ["published", "hidden"], default: "published" },
    moderationNote: { type: String, default: "" }, // why an admin hid it
  },
  { timestamps: true },
);
reviewSchema.index({ agreement: 1, reviewer: 1 }, { unique: true });
reviewSchema.index({ reviewee: 1, revieweeRole: 1, status: 1 });
export type ReviewDoc = InferSchemaType<typeof reviewSchema> & { _id: Types.ObjectId; createdAt: Date };
export const Review = model("Review", reviewSchema);

/* ---------------- Tenancy (created when an agreement is signed by both) ---------------- */
const tenancySchema = new Schema(
  {
    agreement: { type: Schema.Types.ObjectId, ref: "Agreement", required: true, unique: true },
    listing: { type: Schema.Types.ObjectId, ref: "Listing", required: true, index: true },
    landlord: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    tenant: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    agent: { type: Schema.Types.ObjectId, ref: "User", default: null },
    status: { type: String, enum: Object.keys(TENANCY_STATUS), default: "active", index: true },
    startDate: { type: String, required: true }, // YYYY-MM-DD
    endDate: { type: String, required: true }, // end of the fixed term
    monthlyRent: { type: Number, required: true },
    serviceCharge: { type: Number, default: 0 },
    rentDueDay: { type: Number, default: 5 },
    noticeMonths: { type: Number, default: 2 },
    notice: {
      by: { type: String, enum: ["tenant", "landlord", null], default: null },
      givenAt: { type: Date, default: null },
      moveOutDate: { type: String, default: "" }, // YYYY-MM-DD
      reason: { type: String, default: "", maxlength: 500 },
    },
    endedAt: { type: Date, default: null },
    // Tenant information form for the police (DMP). The whole form is personal data, so it is stored
    // encrypted as one blob (lib/identity.ts sealJson); only the two parties can open it.
    policeForm: {
      sealed: { type: String, default: "", select: false },
      submittedAt: { type: Date, default: null },
      filedOn: { type: String, default: "" }, // YYYY-MM-DD, when the owner handed it to the thana
      thana: { type: String, default: "" },
    },
    events: {
      type: [
        {
          at: { type: Date, required: true },
          by: { type: Schema.Types.ObjectId, ref: "User", default: null },
          action: { type: String, required: true },
          note: { type: String, default: "" },
          _id: false,
        },
      ],
      default: [],
    },
  },
  { timestamps: true },
);
export type TenancyDoc = InferSchemaType<typeof tenancySchema> & { _id: Types.ObjectId; createdAt: Date; updatedAt: Date };
export const Tenancy = model("Tenancy", tenancySchema);

/* ---------------- Rent payment (a receipt once the owner confirms it) ---------------- */
const rentPaymentSchema = new Schema(
  {
    tenancy: { type: Schema.Types.ObjectId, ref: "Tenancy", required: true, index: true },
    landlord: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    tenant: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    period: { type: String, required: true }, // YYYY-MM, the month the rent is for
    rent: { type: Number, required: true, min: 0 },
    serviceCharge: { type: Number, default: 0, min: 0 },
    other: { type: Number, default: 0, min: 0 },
    otherNote: { type: String, default: "", maxlength: 120 },
    amount: { type: Number, required: true, min: 1 },
    method: { type: String, enum: Object.keys(PAYMENT_METHODS), required: true },
    reference: { type: String, default: "", maxlength: 60 }, // bKash TrxID, cheque number…
    paidOn: { type: String, required: true }, // YYYY-MM-DD
    status: { type: String, enum: Object.keys(RENT_PAYMENT_STATUS), default: "reported", index: true },
    reportedBy: { type: String, enum: ["tenant", "landlord"], required: true },
    // Issued when the owner confirms; the stored record is the owner's counterfoil (Rent Control Act 1991, s.13(2)).
    receiptNo: { type: String, default: "" },
    confirmedAt: { type: Date, default: null },
    note: { type: String, default: "", maxlength: 300 },
  },
  { timestamps: true },
);
rentPaymentSchema.index({ landlord: 1, receiptNo: 1 }, { unique: true, partialFilterExpression: { receiptNo: { $gt: "" } } });
rentPaymentSchema.index({ tenancy: 1, period: 1 });
export type RentPaymentDoc = InferSchemaType<typeof rentPaymentSchema> & { _id: Types.ObjectId; createdAt: Date; updatedAt: Date };
export const RentPayment = model("RentPayment", rentPaymentSchema);

/* ---------------- Counter (gap-free sequences such as receipt books) ---------------- */
const counterSchema = new Schema({ key: { type: String, required: true, unique: true }, seq: { type: Number, default: 0 } });
export const Counter = model("Counter", counterSchema);

/* ---------------- Admin audit log (append-only) ---------------- */
const adminActionSchema = new Schema(
  {
    admin: { type: Schema.Types.ObjectId, ref: "User", required: true },
    action: { type: String, enum: Object.keys(ADMIN_ACTIONS), required: true },
    targetType: { type: String, enum: ADMIN_TARGETS, required: true },
    target: { type: Schema.Types.ObjectId, required: true },
    // The person the decision affected (listing owner, ID holder, message sender), for their history.
    subject: { type: Schema.Types.ObjectId, ref: "User", default: null },
    label: { type: String, default: "" }, // what the target was called at the time: a listing title, a name
    note: { type: String, default: "" },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);
adminActionSchema.index({ createdAt: -1 });
adminActionSchema.index({ subject: 1, createdAt: -1 });
adminActionSchema.index({ target: 1, createdAt: -1 });
// Records are never edited or removed by the application.
adminActionSchema.pre(["updateOne", "updateMany", "findOneAndUpdate", "replaceOne", "deleteOne", "deleteMany", "findOneAndDelete"], function () {
  throw new Error("The admin audit log is append-only.");
});
adminActionSchema.pre("save", function () {
  if (!this.isNew) throw new Error("The admin audit log is append-only.");
});
export type AdminActionDoc = InferSchemaType<typeof adminActionSchema> & { _id: Types.ObjectId; createdAt: Date };
export const AdminAction = model("AdminAction", adminActionSchema);

/* ---------------- Agent application ---------------- */
const agentApplicationSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    type: { type: String, enum: Object.keys(AGENT_TYPES), required: true },
    displayName: { type: String, required: true, maxlength: 80 },
    tradeLicenceNo: { type: String, default: "", maxlength: 60 },
    documents: { type: [String], default: [] }, // private media ids
    officeAddress: { type: String, default: "", maxlength: 200 },
    areas: { type: [String], required: true },
    experienceYears: { type: Number, default: 0 },
    about: { type: String, default: "", maxlength: 1000 },
    proposedFee: fee(),
    acceptedCodeAt: { type: Date, required: true },
    status: { type: String, enum: Object.keys(AGENT_APPLICATION_STATUS), default: "pending", index: true },
    // True while the application can still change; one open application per person.
    open: { type: Boolean, default: true },
    submittedAt: { type: Date, default: Date.now },
    reviewedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
    reviewedAt: { type: Date, default: null },
    note: { type: String, default: "" },
  },
  { timestamps: true, optimisticConcurrency: true },
);
agentApplicationSchema.index({ user: 1 }, { unique: true, partialFilterExpression: { open: true } });
export type AgentApplicationDoc = InferSchemaType<typeof agentApplicationSchema> & { _id: Types.ObjectId; createdAt: Date };
export const AgentApplication = model("AgentApplication", agentApplicationSchema);

/* ---------------- Agent profile (created on approval) ---------------- */
const agentProfileSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: "User", required: true, unique: true },
    status: { type: String, enum: Object.keys(AGENT_STATUS), default: "active", index: true },
    statusReason: { type: String, default: "" },
    statusAt: { type: Date, default: null },
    type: { type: String, enum: Object.keys(AGENT_TYPES), required: true },
    displayName: { type: String, required: true, maxlength: 80 },
    tradeLicenceNo: { type: String, default: "" },
    areas: { type: [String], default: [], index: true },
    areaRequest: { areas: { type: [String], default: [] }, note: { type: String, default: "" }, at: { type: Date, default: null } },
    defaultFee: fee(),
    officeAddress: { type: String, default: "", maxlength: 200 },
    workingHours: { type: String, default: "", maxlength: 80 },
    about: { type: String, default: "", maxlength: 1000 },
    approvedAt: { type: Date, default: Date.now },
  },
  { timestamps: true },
);
export type AgentProfileDoc = InferSchemaType<typeof agentProfileSchema> & { _id: Types.ObjectId; createdAt: Date };
export const AgentProfile = model("AgentProfile", agentProfileSchema);

/* ---------------- Mandate (the owner's permission for an agent to let their home) ---------------- */
const mandateSchema = new Schema(
  {
    listing: { type: Schema.Types.ObjectId, ref: "Listing", required: true, index: true },
    agent: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    owner: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    ownerName: { type: String, required: true, maxlength: 80 }, // as the agent entered it
    status: { type: String, enum: Object.keys(MANDATE_STATUS), default: "pending", index: true },
    open: { type: Boolean, default: true }, // pending or active; one per listing
    fee: fee(), // what the owner is asked to accept, or accepted
    requestedAt: { type: [Date], default: [] }, // every SMS sent, for the daily limits
    // Set the first time the owner confirms. A mandate that was never confirmed gives the owner nothing to take back.
    confirmedAt: { type: Date, default: null },
    confirmation: { phone: { type: String, default: "" }, ip: { type: String, default: "" }, userAgent: { type: String, default: "" } },
    endedAt: { type: Date, default: null },
    endedBy: { type: String, enum: ["owner", "agent", "admin", null], default: null },
    reason: { type: String, default: "", maxlength: 500 },
  },
  { timestamps: true, optimisticConcurrency: true },
);
mandateSchema.index({ listing: 1 }, { unique: true, partialFilterExpression: { open: true } });
export type MandateDoc = InferSchemaType<typeof mandateSchema> & { _id: Types.ObjectId; createdAt: Date };
export const Mandate = model("Mandate", mandateSchema);

/* ---------------- Settlement (the agent's charge on a signed agreement) ---------------- */
const settlementPaymentSchema = new Schema({
  payer: { type: String, enum: ["tenant", "owner"], required: true },
  amount: { type: Number, required: true, min: 1 },
  method: { type: String, enum: Object.keys(PAYMENT_METHODS), required: true },
  reference: { type: String, default: "", maxlength: 60 },
  paidOn: { type: String, required: true }, // YYYY-MM-DD
  status: { type: String, enum: Object.keys(SETTLEMENT_PAYMENT_STATUS), default: "reported" },
  receiptNo: { type: String, default: "" },
  confirmedAt: { type: Date, default: null },
});

export type SettlementPayment = InferSchemaType<typeof settlementPaymentSchema> & { _id: Types.ObjectId };

const settlementSchema = new Schema(
  {
    number: { type: String, required: true, unique: true },
    agreement: { type: Schema.Types.ObjectId, ref: "Agreement", required: true, unique: true },
    agreementNumber: { type: String, required: true },
    listing: { type: Schema.Types.ObjectId, ref: "Listing", required: true },
    agent: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    owner: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    tenant: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    fee: fee(),
    rentBasis: { type: Number, required: true },
    amount: { type: Number, required: true },
    shares: { tenant: { type: Number, default: 0 }, owner: { type: Number, default: 0 } },
    platformShare: { type: Number, default: 0 },
    status: { type: String, enum: Object.keys(SETTLEMENT_STATUS), default: "due", index: true },
    payments: { type: [settlementPaymentSchema], default: [] },
    dispute: {
      by: { type: Schema.Types.ObjectId, ref: "User", default: null },
      role: { type: String, enum: ["tenant", "landlord", "agent", null], default: null },
      reason: { type: String, default: "", maxlength: 1000 },
      at: { type: Date, default: null },
      resolvedAt: { type: Date, default: null },
      resolvedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
      resolution: { type: String, default: "" },
    },
    events: { type: [{ at: { type: Date, required: true }, by: { type: Schema.Types.ObjectId, ref: "User", default: null }, text: { type: String, required: true }, _id: false }], default: [] },
  },
  { timestamps: true, optimisticConcurrency: true },
);
// Settlements are voided, never removed.
settlementSchema.pre(["deleteOne", "deleteMany", "findOneAndDelete"], function () {
  throw new Error("Settlements cannot be deleted.");
});
export type SettlementDoc = InferSchemaType<typeof settlementSchema> & { _id: Types.ObjectId; createdAt: Date; updatedAt: Date };
export const Settlement = model("Settlement", settlementSchema);
