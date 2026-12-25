import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";
import { createSupabasePublicMediaPattern } from "./lib/supabase-public-media";

const supabaseMediaPattern = createSupabasePublicMediaPattern(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.NODE_ENV === "production",
);

const isProduction = process.env.NODE_ENV === "production";

const securityHeaders = [
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  ...(isProduction
    ? [
        {
          key: "Strict-Transport-Security",
          value: "max-age=31536000; includeSubDomains",
        },
      ]
    : []),
];

const nextConfig: NextConfig = {
  experimental: { globalNotFound: true },
  output: process.env.VERCEL ? undefined : "standalone",
  allowedDevOrigins: ["*.ngrok-free.dev", "*.ngrok-free.app"],
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: securityHeaders,
      },
    ];
  },
  images: {
    formats: ["image/avif", "image/webp"],
    minimumCacheTTL: 86400,
    remotePatterns: [
      ...(supabaseMediaPattern ? [supabaseMediaPattern] : []),
      // Retained until the external MIKA Careers logo host is finalized.
      {
        protocol: "https",
        hostname: "res.cloudinary.com",
      },
    ],
  },
};

export default createNextIntlPlugin("./i18n/request.ts")(nextConfig);
