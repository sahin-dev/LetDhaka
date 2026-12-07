import type { Metadata } from "next";
import { adminQueues } from "@/lib/admin";
import { requireAdmin } from "@/lib/auth";
import { AdminNav } from "./admin-nav";

export const metadata: Metadata = { title: { template: "%s · Admin · ToLet Dhaka", default: "Admin console" }, robots: { index: false, follow: false } };

/**
 * The admin console. The guard runs here, before anything streams, so non-admins get a real redirect;
 * each page checks again because layouts and pages render in parallel.
 */
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  await requireAdmin();
  const q = await adminQueues();
  const counts = {
    review: { count: q.review.count, overdue: q.review.overdue },
    reports: { count: q.reports.count, overdue: q.reports.overdue },
    identity: { count: q.identity.count, overdue: q.identity.overdue },
    messages: { count: q.messages.count, overdue: q.messages.overdue },
    agents: { count: q.agents.count, overdue: q.agents.overdue },
    disputes: { count: q.disputes.count, overdue: q.disputes.overdue },
  };
  return (
    <div className="container-page py-6 lg:py-10">
      <div className="grid gap-6 lg:grid-cols-[220px_minmax(0,1fr)] lg:gap-10">
        <AdminNav counts={counts} />
        <div className="min-w-0">{children}</div>
      </div>
    </div>
  );
}
