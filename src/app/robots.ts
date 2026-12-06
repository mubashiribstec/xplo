import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/site";

export default function robots(): MetadataRoute.Robots {
  const base = siteUrl();
  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/", "/m/", "/jobs/", "/shops/"],
        disallow: [
          "/shops/manage/",
          "/me/",
          "/admin/",
          "/chat/",
          "/api/",
          "/auth/",
          "/verify/",
          "/login/",
        ],
      },
    ],
    sitemap: `${base}/sitemap.xml`,
  };
}
