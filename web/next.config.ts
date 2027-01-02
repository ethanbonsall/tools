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
  webpack(config, { dev, isServer, webpack }) {
    // Next uses eval for browser source maps in development. Keep debugging
    // available with separate map files under the same CSP as production.
    if (dev && !isServer) {
      config.plugins = config.plugins.map((plugin: unknown) =>
        plugin?.constructor.name === "EvalSourceMapDevToolPlugin"
          ? new webpack.SourceMapDevToolPlugin({ filename: "[file].map[query]" })
          : plugin,
      );
    }
    return config;
  },
  turbopack: { root: path.join(__dirname) },
  async headers() {
    // Vercel already sends Strict-Transport-Security (max-age=63072000).
    // Roll out full CSP in Report-Only mode first to verify no breakage.
    const reportOnlyCsp = [
      "default-src 'self'",
      "script-src 'self' https://challenges.cloudflare.com 'unsafe-inline' https://cdn.plaid.com https://va.vercel-scripts.com",
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob: https:",
      "font-src 'self' data:",
      "connect-src 'self' https://*.supabase.co https://cdn.plaid.com https://*.plaid.com https://vitals.vercel-insights.com https://va.vercel-scripts.com",
      "frame-src https://challenges.cloudflare.com https://cdn.plaid.com https://*.plaid.com",
      "form-action 'self'",
      "base-uri 'self'",
      "object-src 'none'",
      "frame-ancestors 'none'",
    ].join("; ");
    return [{
      source: "/:path*",
      headers: [
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        { key: "Content-Security-Policy", value: "base-uri 'self'; object-src 'none'; frame-ancestors 'none'" },
        { key: "Content-Security-Policy-Report-Only", value: reportOnlyCsp },
      ],
    }];
  },
};

export default nextConfig;
