/** What anyone may know about an approved agent. Never includes their documents or their clients. */
import "server-only";
import { Types } from "mongoose";
import { getArea } from "./areas";
import type { AgentType, IdentityStatus } from "./constants";
import { plainFee, type AgentFee } from "./fees";
import { AgentProfile, Listing, Mandate, Settlement, User, type AgentProfileDoc } from "./models";

export type PublicAgent = {
  /** The agent's user id. */
  id: string;
  name: string;
  personName: string;
  type: AgentType;
  areas: string[];
  areaNames: string[];
  about: string;
  officeAddress: string;
  workingHours: string;
  tradeLicenceNo: string;
  approvedAt: string;
  identity: IdentityStatus;
  defaultFee: AgentFee | null;
  liveListings: number;
  /** Homes let through ToLet Dhaka (signed agreements that carried a charge). */
  lettings: number;
  active: boolean;
};

async function decorate(profiles: AgentProfileDoc[]): Promise<PublicAgent[]> {
  if (!profiles.length) return [];
  const ids = profiles.map((p) => p.user as Types.ObjectId);
  const [users, live, let_] = await Promise.all([
    User.find({ _id: { $in: ids } }).select("name identity.status").lean(),
    Listing.aggregate<{ _id: Types.ObjectId; n: number }>([{ $match: { agent: { $in: ids }, status: "live" } }, { $group: { _id: "$agent", n: { $sum: 1 } } }]),
    Settlement.aggregate<{ _id: Types.ObjectId; n: number }>([{ $match: { agent: { $in: ids }, status: { $ne: "void" } } }, { $group: { _id: "$agent", n: { $sum: 1 } } }]),
  ]);
  const byUser = new Map(users.map((u) => [String(u._id), u]));
  const count = (rows: { _id: Types.ObjectId; n: number }[]) => new Map(rows.map((r) => [String(r._id), r.n]));
  const liveBy = count(live);
  const letBy = count(let_);
  return profiles.map((p) => {
    const id = String(p.user);
    const u = byUser.get(id);
    const areas = [...(p.areas as string[])];
    return {
      id,
      name: p.displayName,
      personName: u?.name ?? "",
      type: p.type as AgentType,
      areas,
      areaNames: areas.map((a) => getArea(a)?.name ?? a),
      about: p.about ?? "",
      officeAddress: p.officeAddress ?? "",
      workingHours: p.workingHours ?? "",
      tradeLicenceNo: p.tradeLicenceNo ?? "",
      approvedAt: new Date(p.approvedAt ?? p.createdAt).toISOString(),
      identity: (u?.identity?.status ?? "none") as IdentityStatus,
      defaultFee: plainFee(p.defaultFee),
      liveListings: liveBy.get(id) ?? 0,
      lettings: letBy.get(id) ?? 0,
      active: p.status === "active",
    };
  });
}

export async function publicAgent(userId: unknown) {
  if (!Types.ObjectId.isValid(String(userId))) return null;
  const p = await AgentProfile.findOne({ user: userId }).lean<AgentProfileDoc>();
  return p ? (await decorate([p]))[0] : null;
}

/**
 * The agent behind a tenancy or other record, if any, and whether they still manage that home.
 * While they do, the tenant deals with them and the owner's number stays private.
 */
export async function managingAgent(r: { agent?: unknown; listing: unknown }) {
  if (!r.agent) return null;
  const [agent, mandate] = await Promise.all([publicAgent(r.agent), Mandate.exists({ listing: r.listing, agent: r.agent, status: "active" })]);
  return agent ? { agent, current: !!mandate && agent.active } : null;
}

/** Approved agents, optionally those covering one area. */
export async function publicAgents(area?: string) {
  const profiles = await AgentProfile.find({ status: "active", ...(area ? { areas: area } : {}) })
    .sort({ approvedAt: 1 })
    .limit(100)
    .lean<AgentProfileDoc[]>();
  return decorate(profiles);
}
