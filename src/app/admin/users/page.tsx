import type { Metadata } from "next";
import Link from "next/link";
import { isValidObjectId } from "mongoose";
import { Avatar, Badge, StatusDot } from "@/components/ui";
import { escapeRegex, pageOf, param, type AdminSearchParams } from "@/lib/admin";
import { requireAdmin } from "@/lib/auth";
import { IDENTITY_STATUS, type IdentityStatus } from "@/lib/constants";
import { formatDate, formatPhone, timeAgo } from "@/lib/format";
import type { MongoQuery } from "@/lib/listings";
import { AgentProfile, Listing, User } from "@/lib/models";
import { AdminHeader, DataTable, FilterBar, Pager, td, th } from "../admin-ui";

export const metadata: Metadata = { title: "Users" };

export default async function AdminUsers({ searchParams }: { searchParams: AdminSearchParams }) {
  await requireAdmin();
  const sp = await searchParams;
  const { page, skip, limit } = pageOf(sp);
  const q = param(sp, "q");
  const role = param(sp, "role");
  const status = param(sp, "status");
  const id = param(sp, "id");

  const filter: MongoQuery = {};
  if (["tenant", "landlord", "agent", "admin"].includes(role)) filter.roles = role;
  if (["active", "suspended"].includes(status)) filter.status = status;
  if (id in IDENTITY_STATUS) filter["identity.status"] = id;
  if (q) {
    const digits = q.replace(/\D/g, "");
    if (isValidObjectId(q)) filter._id = q;
    // Phone numbers are stored as +8801XXXXXXXXX; match any part typed as 017…, 88017… or +88017….
    else if (/^[\d\s+-]+$/.test(q) && digits.length >= 4) filter.phone = new RegExp(escapeRegex(digits.replace(/^(00)?88/, "").replace(/^0/, "")));
    else {
      const rx = new RegExp(escapeRegex(q), "i");
      const trading = await AgentProfile.find({ displayName: rx }).distinct("user");
      filter.$or = [{ name: rx }, { _id: { $in: trading } }];
    }
  }

  const [users, total] = await Promise.all([
    User.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).select("name phone roles status identity.status createdAt lastSeenAt").lean(),
    User.countDocuments(filter),
  ]);
  const listingCounts = await Listing.aggregate<{ _id: unknown; n: number }>([
    { $match: { owner: { $in: users.map((u) => u._id) } } },
    { $group: { _id: "$owner", n: { $sum: 1 } } },
  ]);
  const lMap = new Map(listingCounts.map((l) => [String(l._id), l.n]));

  return (
    <>
      <AdminHeader title="Users" subtitle="Search members by name or phone number. Open a member to see their listings, reports and history, or to suspend the account." />
      <FilterBar
        action="/admin/users"
        q={q}
        placeholder="Name, agent name or phone number"
        selects={[
          {
            name: "role",
            label: "Account",
            value: role,
            options: [
              { value: "", label: "All accounts" },
              { value: "tenant", label: "Tenants" },
              { value: "landlord", label: "Owners" },
              { value: "agent", label: "Agents" },
              { value: "admin", label: "Admins" },
            ],
          },
          { name: "status", label: "Status", value: status, options: [{ value: "", label: "Any status" }, { value: "active", label: "Active" }, { value: "suspended", label: "Suspended" }] },
          { name: "id", label: "National ID", value: id, options: [{ value: "", label: "Any ID status" }, ...Object.entries(IDENTITY_STATUS).map(([value, label]) => ({ value, label }))] },
        ]}
      />
      <DataTable
        head={
          <tr>
            <th className={th}>Member</th>
            <th className={th}>Accounts</th>
            <th className={th}>National ID</th>
            <th className={`${th} text-right`}>Listings</th>
            <th className={th}>Joined</th>
            <th className={th}>Last seen</th>
            <th className={th}>Status</th>
          </tr>
        }
        empty={users.length === 0 && <p className="px-4 py-10 text-center text-sm text-ink-500">No members match these filters.</p>}
      >
        {users.map((u) => (
          <tr key={String(u._id)} className="hover:bg-ink-50/60">
            <td className={td}>
              <Link href={`/admin/users/${u._id}`} className="flex items-center gap-3">
                <Avatar name={u.name} className="h-8 w-8 text-xs" />
                <span className="min-w-0">
                  <span className="block truncate font-medium text-ink-900 hover:underline">{u.name || "No name yet"}</span>
                  <span className="num block text-xs text-ink-500">{formatPhone(u.phone)}</span>
                </span>
              </Link>
            </td>
            <td className={td}>
              <div className="flex flex-wrap gap-1">
                {u.roles.includes("admin") ? (
                  <Badge tone="dark">Admin</Badge>
                ) : (
                  <>
                    <Badge>Tenant</Badge>
                    {u.roles.includes("landlord") && <Badge tone="brand">Owner</Badge>}
                    {u.roles.includes("agent") && <Badge tone="blue">Agent</Badge>}
                  </>
                )}
              </div>
            </td>
            <td className={`${td} text-ink-600`}>{IDENTITY_STATUS[(u.identity?.status ?? "none") as IdentityStatus]}</td>
            <td className={`${td} num text-right`}>{lMap.get(String(u._id)) ?? 0}</td>
            <td className={`${td} whitespace-nowrap text-ink-500`}>{formatDate(u.createdAt)}</td>
            <td className={`${td} whitespace-nowrap text-ink-500`}>{u.lastSeenAt ? timeAgo(u.lastSeenAt) : "—"}</td>
            <td className={td}>{u.status === "suspended" ? <StatusDot tone="red">Suspended</StatusDot> : <StatusDot tone="brand">Active</StatusDot>}</td>
          </tr>
        ))}
      </DataTable>
      <Pager page={page} total={total} basePath="/admin/users" params={{ q, role, status, id }} />
    </>
  );
}
