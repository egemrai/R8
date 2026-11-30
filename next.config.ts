import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  output: "standalone",
  reactStrictMode: false,
  async rewrites() {
    return [
      {
        source: "/api/payment/:path*",
        destination: `${process.env.API_GATEWAY_URL}/api/payment/:path*`,
      },
      {
        source: "/api/notifications/:path*",
        destination: `${process.env.API_GATEWAY_URL}/api/notifications/:path*`,
      },
    ]
  },
};

export default nextConfig;
