import mongoose, { Schema, type InferSchemaType, type Model, Types } from "mongoose";
import {
  ADMIN_ACTIONS,
  ADMIN_TARGETS,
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

/* ---------------- User ---------------- */
const userSchema = new Schema(
  {
    phone: { type: String, required: true, unique: true },
    name: { type: String, default: "" },
    roles: { type: [String], enum: ["tenant", "landlord", "admin"], default: ["tenant"] },
    // The account the person is working in (lib/account-mode.ts). Admins ignore it: they are admin-only.
    activeRole: { type: String, enum: ["tenant", "landlord"], default: "tenant" },
    isAgent: { type: Boolean, default: false },
    agencyName: { type: String, default: "" },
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

/* ---------------- Listing ---------------- */
const listingSchema = new Schema(
  {
    owner: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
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
    isAgent: { type: Boolean, default: false },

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
      // editing it sends it back to the review queue. "suspension" holds lift when the owner is restored.
      hold: { type: String, enum: ["admin", "suspension", null], default: null },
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
    landlord: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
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
conversationSchema.index({ listing: 1, tenant: 1 }, { unique: true });
export const Conversation = model("Conversation", conversationSchema);

const messageSchema = new Schema(
  {
    conversation: { type: Schema.Types.ObjectId, ref: "Conversation", required: true, index: true },
    sender: { type: Schema.Types.ObjectId, ref: "User", required: true },
    body: { type: String, required: true, maxlength: 2000 },
    flagged: { type: Boolean, default: false },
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
    audience: { type: String, enum: ["tenant", "landlord", "any"], default: "any" },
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

const agreementSchema = new Schema(
  {
    number: { type: String, required: true, unique: true },
    listing: { type: Schema.Types.ObjectId, ref: "Listing", required: true },
    landlord: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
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
const PROTECTED = ["terms", "contentHash", "seal", "signatures", "number", "listing", "landlord", "tenant"];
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
