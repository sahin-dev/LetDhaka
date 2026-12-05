import "server-only";
import { Types } from "mongoose";
import type { IdentityStatus } from "./constants";
import { Tenancy, User } from "./models";

type Id = Types.ObjectId | string;

/** What one party may know about the other before renting: who they are and what has been checked. */
export type PartyProfile = {
  id: string;
  name: string;
  memberSince: string;
  phoneVerified: boolean;
  identity: IdentityStatus;
  tenancies: number; // signed tenancies on ToLet Dhaka in this role
};

export async function partyProfiles(ids: Id[], role: "tenant" | "landlord") {
  const unique = [...new Set(ids.map(String))];
  if (!unique.length) return new Map<string, PartyProfile>();
  const [users, counts] = await Promise.all([
    User.find({ _id: { $in: unique } }).select("name agencyName createdAt phoneVerifiedAt identity.status").lean(),
    Tenancy.aggregate<{ _id: Types.ObjectId; n: number }>([{ $match: { [role]: { $in: unique.map((i) => new Types.ObjectId(i)) } } }, { $group: { _id: `$${role}`, n: { $sum: 1 } } }]),
  ]);
  const cMap = new Map(counts.map((c) => [String(c._id), c.n]));
  return new Map(
    users.map((u) => [
      String(u._id),
      {
        id: String(u._id),
        name: u.agencyName || u.name || (role === "tenant" ? "Tenant" : "Owner"),
        memberSince: new Date(u.createdAt as unknown as Date).toISOString(),
        phoneVerified: !!u.phoneVerifiedAt,
        identity: (u.identity?.status ?? "none") as IdentityStatus,
        tenancies: cMap.get(String(u._id)) ?? 0,
      } satisfies PartyProfile,
    ]),
  );
}

export async function partyProfile(id: Id, role: "tenant" | "landlord") {
  return (await partyProfiles([id], role)).get(String(id)) ?? null;
}
