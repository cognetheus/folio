import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Standalone output keeps the Docker runtime image small.
  output: "standalone",
  // Auth-gated pages read cookies on every request; the classic dynamic model
  // is simpler and more predictable here than Cache Components.
  cacheComponents: false,
  experimental: {
    serverActions: {
      // Document saves and imports travel through Server Actions; content is capped at 2 MB in the
      // database and Word imports at 4 MB (Netlify rejects request bodies over 6 MB).
      bodySizeLimit: "5mb",
    },
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
