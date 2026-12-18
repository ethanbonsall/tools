import type { NextConfig } from "next";
import path from "path";
import { readFileSync } from "node:fs";

// Bundle the public font files at build time, independent of the function's working directory.
const garamond = (weight: number) => readFileSync(path.join(__dirname,
  "node_modules/@fontsource/eb-garamond/files", "eb-garamond-latin-" + weight + "-normal.woff"
)).toString("base64");

const nextConfig: NextConfig = {
  reactStrictMode: true,
  env: { RESUME_REGULAR: garamond(400), RESUME_BOLD: garamond(700) },
  devIndicators: false,
  poweredByHeader: false,
  turbopack: { root: path.join(__dirname) },
  async headers() {
    return [{
      source: "/:path*",
      headers: [
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        { key: "Content-Security-Policy", value: "base-uri 'self'; object-src 'none'; frame-ancestors 'none'" },
      ],
    }];
  },
};

export default nextConfig;
