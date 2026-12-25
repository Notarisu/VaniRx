import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Vercel does not copy public/ into server functions, and lib/recordings.ts reads it at run time.
  outputFileTracingIncludes: {
    "/clinic": ["./public/recordings/**/*"],
    "/clinic/[visitId]/**": ["./public/recordings/**/*"],
    "/p/[token]/**": ["./public/recordings/**/*"],
    "/api/**": ["./public/recordings/**/*"],
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "same-origin" },
          { key: "Permissions-Policy", value: "microphone=(self), camera=(), geolocation=()" },
        ],
      },
      {
        source: "/p/:path*",
        headers: [
          { key: "X-Robots-Tag", value: "noindex, nofollow, noarchive" },
          { key: "Referrer-Policy", value: "no-referrer" },
        ],
      },
    ];
  },
};

export default nextConfig;
