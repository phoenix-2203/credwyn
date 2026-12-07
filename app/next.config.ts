import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // client/ is a sibling folder (file:../client) shipped as TypeScript source
  transpilePackages: ["@credwyn/client"],
  experimental: { externalDir: true },
  reactStrictMode: true,
};

export default nextConfig;
