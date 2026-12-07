import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Standalone output keeps the Docker runtime image small.
  output: "standalone",
  // Auth-gated pages read cookies on every request; the classic dynamic model
  // is simpler and more predictable here than Cache Components.
  cacheComponents: false,
  experimental: {
    serverActions: {
      // Document saves travel through Server Actions; content is capped at 2 MB in the database.
      bodySizeLimit: "3mb",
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
