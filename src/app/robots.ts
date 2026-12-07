import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  const site = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";
  return {
    rules: {
      userAgent: "*",
      allow: ["/", "/search", "/listings/", "/agents", "/become-agent", "/terms", "/privacy"],
      disallow: ["/api/", "/admin", "/dashboard", "/agent$", "/agent/", "/become-agent/", "/mandates/", "/settlements/", "/messages", "/agreements", "/viewings", "/my-home", "/account", "/saved", "/preferences", "/login"],
    },
    sitemap: `${site}/sitemap.xml`,
  };
}
