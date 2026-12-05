import { publicRenterPage } from "@/lib/auth";

/**
 * Search is a tenant-account page. The check lives in the layout so it runs before loading.tsx starts streaming,
 * which keeps the redirect a real HTTP redirect. (Layouts cannot read the query, so filters are not carried over.)
 */
export default async function SearchLayout({ children }: { children: React.ReactNode }) {
  await publicRenterPage("/search");
  return children;
}
