import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono, Hind_Siliguri, Newsreader } from "next/font/google";
import Link from "next/link";
import { Toaster } from "sonner";
import { SiteHeader } from "@/components/site-header";
import { Logo } from "@/components/logo";
import { modeOf } from "@/lib/account-mode";
import { getCurrentUser } from "@/lib/auth";
import "./globals.css";

const geist = Geist({ variable: "--font-geist", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });
const newsreader = Newsreader({ variable: "--font-newsreader", subsets: ["latin"], style: ["normal", "italic"] });
const hind = Hind_Siliguri({ variable: "--font-hind", subsets: ["bengali", "latin"], weight: ["400", "500", "600", "700"] });

// Every page depends on the signed-in user or live listings, so nothing is prerendered at build time.
export const dynamic = "force-dynamic";

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: { default: "ToLet Dhaka · Rent a home in Dhaka", template: "%s · ToLet Dhaka" },
  description:
    "Family flats, bachelor flats, sublets and seats across Dhaka. Every cost shown up front, owners who verify their phone, viewings booked online and a signed agreement at the end.",
  openGraph: { siteName: "ToLet Dhaka", type: "website", locale: "en_BD" },
};

export const viewport: Viewport = { themeColor: "#f8f7f4" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${geist.variable} ${geistMono.variable} ${newsreader.variable} ${hind.variable}`}>
      <body className="flex min-h-dvh flex-col">
        <a href="#content" className="sr-only z-[100] rounded-lg bg-ink-900 px-4 py-2 text-sm font-medium text-white focus:not-sr-only focus:fixed focus:left-3 focus:top-3">
          Skip to content
        </a>
        <SiteHeader />
        <main id="content" className="flex-1">{children}</main>
        <SiteFooter />
        <Toaster
          position="top-center"
          toastOptions={{
            style: { fontFamily: "var(--font-geist)", borderRadius: "10px", border: "1px solid var(--color-ink-200)", boxShadow: "var(--shadow-lift)" },
          }}
        />
      </body>
    </html>
  );
}

/** Footer links follow the account like the header: guests see both sides, each account only its own, admins none. */
async function SiteFooter() {
  let mode: ReturnType<typeof modeOf> = null;
  try {
    mode = modeOf(await getCurrentUser());
  } catch {
    // The footer must render even when the session cannot be read.
  }
  const col = "flex flex-col gap-2 text-sm";
  const link = "text-ink-600 transition hover:text-ink-900";
  const head = "mb-1 text-[13px] font-semibold text-ink-900";
  const showRenting = !mode || mode === "tenant";
  const showLetting = !mode || mode === "landlord";
  const showAgency = mode === "agent";
  return (
    <footer className="mt-24 border-t border-ink-200 bg-white print:hidden">
      <div className="container-page grid gap-10 py-14 sm:grid-cols-2 lg:grid-cols-[1.6fr_1fr_1fr_1fr]">
        <div>
          <Logo />
          <p className="mt-4 max-w-xs text-sm leading-relaxed text-ink-500">
            Renting in Dhaka, from the first search to the signed agreement, with owners and approved agents.
          </p>
          <p className="mt-2 font-bangla text-sm text-ink-500">ঢাকায় বাসা খোঁজা এখন সহজ।</p>
        </div>
        {showRenting && (
          <nav className={col} aria-label="Tenants">
            <span className={head}>Renting</span>
            <Link className={link} href="/search">Search homes</Link>
            <Link className={link} href="/for-you">Matched for you</Link>
            <Link className={link} href="/viewings">Your viewings</Link>
            <Link className={link} href="/my-home">Your home</Link>
            <Link className={link} href="/agents">Find an agent</Link>
          </nav>
        )}
        {showLetting && (
          <nav className={col} aria-label="Owners">
            <span className={head}>Letting</span>
            <Link className={link} href="/dashboard/listings/new">List a property</Link>
            <Link className={link} href="/dashboard">Owner dashboard</Link>
            <Link className={link} href="/agreements/new">Prepare an agreement</Link>
            <Link className={link} href="/plans">ToLet Plus</Link>
            <Link className={link} href="/become-agent">Become an agent</Link>
          </nav>
        )}
        {showAgency && (
          <nav className={col} aria-label="Agency">
            <span className={head}>Agency work</span>
            <Link className={link} href="/agent">Agent dashboard</Link>
            <Link className={link} href="/agent/listings/new">List a home for an owner</Link>
            <Link className={link} href="/agent/earnings">Charges and earnings</Link>
            <Link className={link} href="/agent/profile">Agent profile</Link>
          </nav>
        )}
        {mode === "tenant" && (
          <nav className={col} aria-label="Account">
            <span className={head}>Your account</span>
            <Link className={link} href="/plans">ToLet Plus</Link>
            <Link className={link} href="/account">Profile and verification</Link>
            <Link className={link} href="/switch?to=landlord">Own a home? Open your owner account</Link>
          </nav>
        )}
        <div className={col}>
          <span className={head}>Staying safe</span>
          <p className="text-ink-600">Never pay an advance before you have seen the home and the owner’s papers.</p>
          <p className="text-ink-600">Use the in-app agreement so both sides sign the same text.</p>
        </div>
      </div>
      <div className="border-t border-ink-100">
        <div className="container-page flex flex-col gap-2 py-5 text-xs text-ink-500 sm:flex-row sm:justify-between">
          <span>© {new Date().getFullYear()} ToLet Dhaka</span>
          <span className="flex gap-4">
            <Link className={link} href="/terms">Terms of use</Link>
            <Link className={link} href="/privacy">Privacy policy</Link>
          </span>
          <span>Map data © OpenStreetMap contributors</span>
        </div>
      </div>
    </footer>
  );
}
