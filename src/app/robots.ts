import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  const site = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";
  return {
    rules: {
      userAgent: "*",
      allow: ["/", "/search", "/listings/"],
      disallow: ["/api/", "/admin", "/dashboard", "/messages", "/agreements", "/viewings", "/my-home", "/account", "/saved", "/preferences", "/login"],
    },
    sitemap: `${site}/sitemap.xml`,
  };
}
