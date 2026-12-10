import type { NextConfig } from "next";
import path from "node:path";

const nextConfig: NextConfig = {
  // client/ is a sibling folder (file:../client) shipped as TypeScript source
  transpilePackages: ["@credwyn/client"],
  experimental: { externalDir: true },
  reactStrictMode: true,
  // CREDWYN_EXPORT=1 builds plain static files into out/ (every page is static), served by Caddy on the VPS.
  ...(process.env.CREDWYN_EXPORT ? { output: "export" as const, trailingSlash: true } : {}),
  // client/ is outside this folder and CI doesn't install its packages: resolve its imports (CosmJS) from here.
  webpack: config => {
    config.resolve.modules = [path.resolve(__dirname, "node_modules"), "node_modules"];
    return config;
  },
};

export default nextConfig;
