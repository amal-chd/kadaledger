import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Separate build dir for the local emulator stack (scripts/dev/local-stack.sh),
  // so it can run next to a normal `next dev`. Unset everywhere else.
  distDir: process.env.NEXT_DIST_DIR || '.next',
  outputFileTracingIncludes: {
    '/api/payments/store-sync': ['./lib/payments/certificates/AppleRootCA-G3.cer'],
    '/api/payments/store-webhook/apple': ['./lib/payments/certificates/AppleRootCA-G3.cer'],
  },
  reactStrictMode: true,
  poweredByHeader: false,
  compress: true,
  generateEtags: true,
  pageExtensions: ["ts", "tsx"],
  experimental: {
    serverActions: {
      bodySizeLimit: '2mb',
    },
  },
  // Skip static optimization for API routes
  skipTrailingSlashRedirect: true,
  // async rewrites() {
  //   return [
  //     {
  //       source: '/api/:path*',
  //       destination: `${process.env.BACKEND_URL || 'http://localhost:4000'}/:path*`,
  //     },
  //   ];
  // },
};

export default nextConfig;
