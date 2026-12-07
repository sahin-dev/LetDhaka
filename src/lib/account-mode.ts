/**
 * Account modes. One login holds a tenant account, an owner account once they list a home, and an agent
 * account once ToLet Dhaka approves them; the person works in one at a time and switches between them.
 * Admin accounts are admin-only and never switch. Client-safe: no server imports.
 */
export type AccountMode = "tenant" | "landlord" | "agent" | "admin";
export type MemberMode = Exclude<AccountMode, "admin">;

export const MODE_LABEL: Record<AccountMode, string> = { tenant: "Tenant", landlord: "Owner", agent: "Agent", admin: "Admin" };
export const MODE_LABEL_BN: Record<AccountMode, string> = { tenant: "ভাড়াটিয়া", landlord: "বাড়িওয়ালা", agent: "এজেন্ট", admin: "অ্যাডমিন" };

/** Where each account lands after logging in or switching. */
export const MODE_HOME: Record<AccountMode, string> = { tenant: "/", landlord: "/dashboard", agent: "/agent", admin: "/admin" };

export const MODE_SUMMARY: Record<MemberMode, string> = {
  tenant: "Search homes, book viewings, message owners and agents, and manage the home you rent: agreement, rent receipts and moving out.",
  landlord: "List homes, answer enquiries, confirm viewings, prepare agreements, and issue rent receipts to your tenants.",
  agent: "List homes for owners in your approved areas, deal with tenants, prepare agreements and track your charges.",
};

export const isMemberMode = (v: unknown): v is MemberMode => v === "tenant" || v === "landlord" || v === "agent";

/** The accounts a person can switch between. The agent account exists only while they are an approved agent. */
export function memberModes(user: { roles?: string[] | null }): MemberMode[] {
  return user.roles?.includes("agent") ? ["tenant", "landlord", "agent"] : ["tenant", "landlord"];
}

/** The account the user is working in. Admin wins over everything and cannot be switched away from. */
export function modeOf(user: { roles?: string[] | null; activeRole?: string | null } | null | undefined): AccountMode | null {
  if (!user) return null;
  if (user.roles?.includes("admin")) return "admin";
  if (user.activeRole === "agent" && user.roles?.includes("agent")) return "agent";
  return user.activeRole === "landlord" ? "landlord" : "tenant";
}

/** Path of the page that offers to switch accounts, then continues to `next`. */
export const switchHref = (to: MemberMode, next: string) => `/switch?to=${to}&next=${encodeURIComponent(next)}`;
