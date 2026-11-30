import type { MetadataRoute } from "next";
import { getCanonicalOrigin } from "@/lib/public-url";

const PUBLIC_ALLOW_PATHS = ["/", "/llms.txt", "/llms-full.txt"];

const PRIVATE_DISALLOW_PATHS = [
  "/admin/",
  "/api/",
  "/auth/",
  "/store/cart",
  "/store/checkout",
  "/store/orders",
  "/en/auth/",
  "/en/store/cart",
  "/en/store/checkout",
  "/en/store/orders",
  "/zh-cn/auth/",
  "/zh-cn/store/cart",
  "/zh-cn/store/checkout",
  "/zh-cn/store/orders",
];

const AI_CRAWLER_USER_AGENTS = [
  "OAI-SearchBot",
  "ChatGPT-User",
  "GPTBot",
  "PerplexityBot",
  "ClaudeBot",
  "Claude-SearchBot",
  "Google-Extended",
  "Applebot-Extended",
];

export default function robots(): MetadataRoute.Robots {
  const baseUrl = getCanonicalOrigin();
  return {
    rules: [
      {
        userAgent: "*",
        allow: PUBLIC_ALLOW_PATHS,
        disallow: PRIVATE_DISALLOW_PATHS,
      },
      {
        userAgent: AI_CRAWLER_USER_AGENTS,
        allow: PUBLIC_ALLOW_PATHS,
        disallow: PRIVATE_DISALLOW_PATHS,
      },
    ],
    sitemap: `${baseUrl}/sitemap.xml`,
  };
}
