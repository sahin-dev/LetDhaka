import type { Metadata } from "next";
import Link from "next/link";
import { pageOf, param, type AdminSearchParams } from "@/lib/admin";
import { requireAdmin } from "@/lib/auth";
import { ADMIN_ACTIONS, type AdminActionKey } from "@/lib/constants";
import { formatDateTime } from "@/lib/format";
import type { MongoQuery } from "@/lib/listings";
import { AdminAction, User } from "@/lib/models";
import { AdminHeader, DataTable, FilterBar, Pager, td, th } from "../admin-ui";

export const metadata: Metadata = { title: "Activity log" };

const GROUPS = { listing: "Listings", report: "Reports", identity: "National ID", user: "Accounts", message: "Messages", review: "Reviews", agent: "Agents", settlement: "Agent charges" } as const;

export default async function ActivityLog({ searchParams }: { searchParams: AdminSearchParams }) {
  await requireAdmin();
  const sp = await searchParams;
  const { page, skip, limit } = pageOf(sp);
  const group = param(sp, "type");
  const by = param(sp, "admin");

  const filter: MongoQuery = {};
  if (group in GROUPS) filter.action = { $in: Object.keys(ADMIN_ACTIONS).filter((k) => k.startsWith(`${group}.`)) };
  const admins = await User.find({ roles: "admin" }).select("name phone").lean();
  if (admins.some((a) => String(a._id) === by)) filter.admin = by;

  const [rows, total] = await Promise.all([AdminAction.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(), AdminAction.countDocuments(filter)]);
  const aMap = new Map(admins.map((a) => [String(a._id), a.name || a.phone]));
  const targetHref = (r: (typeof rows)[number]) => {
    if (r.targetType === "listing") return `/listings/${r.target}`;
    if (r.targetType === "user") return `/admin/users/${r.target}`;
    if (r.targetType === "settlement") return `/admin/settlements?id=${r.target}`;
    return r.subject ? `/admin/users/${r.subject}` : null;
  };

  return (
    <>
      <AdminHeader title="Activity log" subtitle="Every admin decision, newest first. The log is append-only: entries cannot be edited or deleted from the application." />
      <FilterBar
        action="/admin/activity"
        selects={[
          { name: "type", label: "Type", value: group, options: [{ value: "", label: "All decisions" }, ...Object.entries(GROUPS).map(([value, label]) => ({ value, label }))] },
          { name: "admin", label: "Admin", value: by, options: [{ value: "", label: "All admins" }, ...admins.map((a) => ({ value: String(a._id), label: a.name || a.phone }))] },
        ]}
      />
      <DataTable
        head={
          <tr>
            <th className={th}>When</th>
            <th className={th}>Admin</th>
            <th className={th}>Decision</th>
            <th className={th}>About</th>
            <th className={th}>Note</th>
          </tr>
        }
        empty={rows.length === 0 && <p className="px-4 py-10 text-center text-sm text-ink-500">No decisions recorded{filter.action || filter.admin ? " for these filters" : " yet"}.</p>}
      >
        {rows.map((r) => {
          const href = targetHref(r);
          return (
            <tr key={String(r._id)}>
              <td className={`${td} whitespace-nowrap text-ink-500`}>{formatDateTime(r.createdAt)}</td>
              <td className={`${td} whitespace-nowrap`}>{aMap.get(String(r.admin)) ?? "Former admin"}</td>
              <td className={`${td} whitespace-nowrap font-medium text-ink-900`}>{ADMIN_ACTIONS[r.action as AdminActionKey] ?? r.action}</td>
              <td className={`${td} max-w-[220px]`}>
                {href ? (
                  <Link href={href} className="line-clamp-1 hover:underline">
                    {r.label || "Open"}
                  </Link>
                ) : (
                  <span className="line-clamp-1">{r.label}</span>
                )}
              </td>
              <td className={`${td} max-w-xs text-ink-600`}>
                <span className="line-clamp-2">{r.note || "—"}</span>
              </td>
            </tr>
          );
        })}
      </DataTable>
      <Pager page={page} total={total} basePath="/admin/activity" params={{ type: group, admin: by }} />
    </>
  );
}
