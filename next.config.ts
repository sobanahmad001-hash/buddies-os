import type { NextConfig } from "next";
const withPWA = require("next-pwa")({
  dest: "public",
  register: true,
  importScripts: ["/trading-lab-push.js"],
  skipWaiting: true,
  disable: process.env.NODE_ENV === "development",
  fallbacks: {
    document: "/offline.html",
  },
  runtimeCaching: [
    { urlPattern: /\/api\/trading-lab\//, handler: "NetworkOnly", method: "GET", options: {} },
    {
      urlPattern: /^https?.*/,
      handler: "NetworkFirst",
      options: { cacheName: "buddies-cache", expiration: { maxEntries: 200, maxAgeSeconds: 86400 } }
    }
  ]
});

const nextConfig: NextConfig = {
  eslint: { ignoreDuringBuilds: false },
  typescript: { ignoreBuildErrors: false },
};

module.exports = withPWA(nextConfig);
