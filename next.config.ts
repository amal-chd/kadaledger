import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Separate build dir for the local emulator stack (scripts/dev/local-stack.sh),
  // so it can run next to a normal `next dev`. Unset everywhere else.
  distDir: process.env.NEXT_DIST_DIR || '.next',
  // A self-contained server for the Cloud Run image (Dockerfile). Unset everywhere else.
  output: process.env.NEXT_OUTPUT === 'standalone' ? 'standalone' : undefined,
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
  images: {
    // Keep each resized copy for 31 days, browsers included: give a replaced picture a new file name.
    minimumCacheTTL: 2678400,
  },
  async headers() {
    return [
      {
        // Set here rather than in a proxy, which would run extra code on every API call.
        source: '/api/:path*',
        headers: [
          // Account data: no CDN may keep it. Firebase Hosting would otherwise hold a 404 for 10 minutes.
          { key: 'Cache-Control', value: 'private, no-store' },
          { key: 'Access-Control-Allow-Origin', value: '*' },
          { key: 'Access-Control-Allow-Methods', value: 'GET, POST, PUT, DELETE, OPTIONS, PATCH' },
          { key: 'Access-Control-Allow-Headers', value: 'Content-Type, Authorization, X-Requested-With, Idempotency-Key, X-Timezone, X-Timezone-Offset' },
        ],
      },
      {
        // Without this, browsers ask for every picture again on each visit.
        source: '/:dir(brand|screens|about|release)/:path*',
        headers: [{ key: 'Cache-Control', value: 'public, max-age=86400, stale-while-revalidate=604800' }],
      },
    ];
  },
  async redirects() {
    return [
      // 20 template posts were removed on 25 Dec 2026. Send their old links to the blog.
      { source: '/blog/growth-hack-strategy-:n(\\d+)', destination: '/blog', permanent: true },
    ];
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
