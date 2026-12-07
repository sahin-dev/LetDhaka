import type { Metadata } from "next";
import Link from "next/link";
import { AlertTriangle, ArrowRight, CheckCircle2, ClipboardCheck, Flag, HandCoins, IdCard, MessageSquareWarning, UserCheck } from "lucide-react";
import { cn } from "@/components/ui";
import { adminQueues, type QueueStat } from "@/lib/admin";
import { requireAdmin } from "@/lib/auth";
import { ADMIN_ACTIONS, LISTING_STATUS, type AdminActionKey, type ListingStatus } from "@/lib/constants";
import { formatBDT, timeAgo } from "@/lib/format";
import { AdminAction, Agreement, Conversation, Listing, Subscription, Tenancy, User, Viewing } from "@/lib/models";
import { AdminHeader, DailyColumns, StatTile } from "./admin-ui";

export const metadata: Metadata = { title: "Overview" };

const DAY = 86_400_000;
const DAYS = 30;
const daysAgo = (n: number) => new Date(Date.now() - n * DAY);

/** Counts per Dhaka calendar day for the last DAYS days, zero-filled. */
async function daily(model: typeof Listing | typeof User): Promise<{ day: string; n: number }[]> {
  const dhakaDay = (i: number) => new Date(Date.now() + 6 * 3_600_000 - (DAYS - 1 - i) * DAY).toISOString().slice(0, 10);
  const since = new Date(`${dhakaDay(0)}T00:00:00+06:00`);
  const rows = await (model as typeof Listing).aggregate<{ _id: string; n: number }>([
    { $match: { createdAt: { $gte: since } } },
    { $group: { _id: { $dateToString: { format: "%Y-%m-%d", date: "$createdAt", timezone: "Asia/Dhaka" } }, n: { $sum: 1 } } },
  ]);
  const byDay = new Map(rows.map((r) => [r._id, r.n]));
  return Array.from({ length: DAYS }, (_, i) => ({ day: dhakaDay(i), n: byDay.get(dhakaDay(i)) ?? 0 }));
}

export default async function AdminOverview() {
  await requireAdmin();
  const [d7, d14, d30] = [daysAgo(7), daysAgo(14), daysAgo(30)];

  const [queues, users, users7, suspended, byStatus, published7, leads7, leadsPrev, viewings7, viewingsPrev, signed30, tenancies, revenue, listingDays, userDays, recent] =
    await Promise.all([
      adminQueues(),
      User.countDocuments({ roles: { $ne: "admin" } }),
      User.countDocuments({ roles: { $ne: "admin" }, createdAt: { $gte: d7 } }),
      User.countDocuments({ status: "suspended" }),
      Listing.aggregate<{ _id: ListingStatus; n: number }>([{ $group: { _id: "$status", n: { $sum: 1 } } }]),
      Listing.countDocuments({ publishedAt: { $gte: d7 } }),
      Conversation.countDocuments({ createdAt: { $gte: d7 } }),
      Conversation.countDocuments({ createdAt: { $gte: d14, $lt: d7 } }),
      Viewing.countDocuments({ createdAt: { $gte: d7 } }),
      Viewing.countDocuments({ createdAt: { $gte: d14, $lt: d7 } }),
      Agreement.countDocuments({ status: "executed", "seal.at": { $gte: d30 } }),
      Tenancy.countDocuments({ status: { $in: ["active", "notice"] } }),
      Subscription.aggregate<{ total: number; n: number }>([{ $match: { createdAt: { $gte: d30 } } }, { $group: { _id: null, total: { $sum: "$amount" }, n: { $sum: 1 } } }]),
      daily(Listing),
      daily(User),
      AdminAction.find().sort({ createdAt: -1 }).limit(8).lean(),
    ]);
  const status = new Map(byStatus.map((s) => [s._id, s.n]));
  const admins = new Map((await User.find({ _id: { $in: recent.map((r) => r.admin) } }).select("name phone").lean()).map((a) => [String(a._id), a.name || a.phone]));
  const weekBefore = (n: number) => `${n.toLocaleString("en-IN")} the week before`;
  const totalOpen = queues.review.count + queues.reports.count + queues.identity.count + queues.messages.count + queues.agents.count + queues.disputes.count;

  return (
    <>
      <AdminHeader title="Overview" subtitle="What needs a decision now, and how the marketplace is doing." />

      <section className="mt-6">
        <h2 className="sr-only">Queues</h2>
        <div className="grid grid-cols-2 gap-3 xl:grid-cols-3">
          <QueueCard href="/admin/review" icon={ClipboardCheck} label="Listings to review" stat={queues.review} unit="listing" />
          <QueueCard href="/admin/reports" icon={Flag} label="Reported listings" stat={queues.reports} unit="listing" extra={queues.reports.scam ? `${queues.reports.scam} with scam reports` : undefined} />
          <QueueCard href="/admin/identity" icon={IdCard} label="ID checks" stat={queues.identity} unit="submission" />
          <QueueCard href="/admin/messages" icon={MessageSquareWarning} label="Flagged messages" stat={queues.messages} unit="message" />
          <QueueCard href="/admin/agent-applications" icon={UserCheck} label="Agent applications" stat={queues.agents} unit="application" />
          <QueueCard href="/admin/settlements" icon={HandCoins} label="Disputed agent charges" stat={queues.disputes} unit="dispute" />
        </div>
        {totalOpen === 0 && (
          <p className="mt-3 flex items-center gap-1.5 text-sm text-ink-500">
            <CheckCircle2 className="h-4 w-4 text-brand-600" /> All queues are clear.
          </p>
        )}
      </section>

      <section className="mt-10">
        <h2 className="text-[15px] font-semibold text-ink-900">Marketplace</h2>
        <div className="mt-3 grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-ink-200 bg-ink-200 md:grid-cols-3 xl:grid-cols-6">
          <StatTile label="Members" value={users} detail={`+${users7} in 7 days${suspended ? ` · ${suspended} suspended` : ""}`} href="/admin/users" />
          <StatTile label="Live listings" value={status.get("live") ?? 0} detail={`${published7} published in 7 days`} href="/admin/listings?status=live" />
          <StatTile label="Enquiries, 7 days" value={leads7} detail={weekBefore(leadsPrev)} />
          <StatTile label="Viewings booked, 7 days" value={viewings7} detail={weekBefore(viewingsPrev)} />
          <StatTile label="Agreements signed, 30 days" value={signed30} detail={`${tenancies} tenancies running`} />
          <StatTile label="ToLet Plus, 30 days" value={formatBDT(revenue[0]?.total ?? 0)} detail={`${revenue[0]?.n ?? 0} subscriptions`} />
        </div>
      </section>

      <section className="mt-10 grid gap-4 xl:grid-cols-2">
        <h2 className="sr-only">Growth</h2>
        <DailyColumns title="New listings per day" data={listingDays} unit="listings" />
        <DailyColumns title="New sign-ups per day" data={userDays} unit="sign-ups" />
      </section>

      <div className="mt-10 grid gap-8 xl:grid-cols-[320px_minmax(0,1fr)]">
        <section>
          <h2 className="text-[15px] font-semibold text-ink-900">Listings by status</h2>
          <ul className="mt-3 divide-y divide-ink-100 rounded-xl border border-ink-200 bg-white">
            {(Object.keys(LISTING_STATUS) as ListingStatus[]).map((s) => (
              <li key={s}>
                <Link href={`/admin/listings?status=${s}`} className="flex items-center justify-between px-4 py-2.5 text-sm hover:bg-ink-50">
                  <span className="text-ink-700">{LISTING_STATUS[s]}</span>
                  <span className="num font-medium text-ink-900">{(status.get(s) ?? 0).toLocaleString("en-IN")}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>

        <section className="min-w-0">
          <div className="flex items-baseline justify-between">
            <h2 className="text-[15px] font-semibold text-ink-900">Recent decisions</h2>
            <Link href="/admin/activity" className="text-[13px] font-medium text-brand-700 hover:underline">
              Activity log
            </Link>
          </div>
          {recent.length === 0 ? (
            <p className="mt-3 rounded-xl border border-dashed border-ink-300 px-4 py-8 text-center text-sm text-ink-500">No admin decisions yet.</p>
          ) : (
            <ul className="mt-3 divide-y divide-ink-100 rounded-xl border border-ink-200 bg-white">
              {recent.map((r) => (
                <li key={String(r._id)} className="flex items-start justify-between gap-4 px-4 py-2.5 text-sm">
                  <div className="min-w-0">
                    <span className="font-medium text-ink-900">{ADMIN_ACTIONS[r.action as AdminActionKey]}</span>
                    {r.label && <span className="text-ink-600"> · {r.label}</span>}
                    <div className="truncate text-xs text-ink-500">
                      {admins.get(String(r.admin)) ?? "Admin"}
                      {r.note ? ` · “${r.note}”` : ""}
                    </div>
                  </div>
                  <span className="shrink-0 text-xs text-ink-500">{timeAgo(r.createdAt)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </>
  );
}

function QueueCard({
  href,
  icon: Icon,
  label,
  stat,
  unit,
  extra,
}: {
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  stat: QueueStat;
  unit: string;
  extra?: string;
}) {
  const late = stat.overdue > 0;
  return (
    <Link
      href={href}
      className={cn("group flex flex-col rounded-xl border bg-white p-4 transition-colors hover:border-ink-400", late ? "border-red-200" : "border-ink-200")}
    >
      <div className="flex items-center gap-2 text-[13px] text-ink-500">
        <Icon className="h-4 w-4" /> {label}
        <ArrowRight className="ml-auto h-4 w-4 text-ink-300 transition-transform group-hover:translate-x-0.5 group-hover:text-ink-500" />
      </div>
      <div className="num mt-2 text-3xl font-semibold tracking-[-0.01em] text-ink-900">{stat.count.toLocaleString("en-IN")}</div>
      <div className="mt-1 min-h-5 text-xs">
        {stat.count === 0 ? (
          <span className="text-ink-500">Nothing waiting</span>
        ) : late ? (
          <span className="inline-flex items-center gap-1 font-medium text-red-700">
            <AlertTriangle className="h-3.5 w-3.5" /> {stat.overdue} past the {stat.slaHours}-hour target
          </span>
        ) : (
          <span className="text-ink-500">
            Oldest {unit} {stat.oldest ? timeAgo(stat.oldest) : ""} · within target
          </span>
        )}
      </div>
      {extra && <div className="mt-0.5 text-xs font-medium text-red-700">{extra}</div>}
    </Link>
  );
}
