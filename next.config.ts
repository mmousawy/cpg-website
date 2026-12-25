import bundleAnalyzer from '@next/bundle-analyzer';
import { readFileSync } from 'fs';
import type { NextConfig } from 'next';

// Read version from package.json
const pkg = JSON.parse(readFileSync('./package.json', 'utf-8')) as { version: string };

const withBundleAnalyzer = bundleAnalyzer({
  enabled: process.env.ANALYZE === 'true',
});

const nextConfig: NextConfig = {
  // Hostnames only (no scheme). Cloudflare quick tunnels change subdomain each run.
  allowedDevOrigins: ['*.trycloudflare.com'],
  // Standalone output for Docker / Coolify (see Dockerfile)
  output: 'standalone',
  env: {
    NEXT_PUBLIC_APP_VERSION: pkg.version,
    NEXT_PUBLIC_COPYRIGHT_YEAR: String(new Date().getFullYear()),
  },
  // Enable 'use cache' directive for data layer caching.
  // This app adopted Cache Components before Partial Prefetching existed.
  // Keep the previous per-link prefetch until that migration is done.
  cacheComponents: true,
  partialPrefetching: false,
  cacheLife: {
    // Tag-invalidated content: no client stale window (avoids hard-refresh requirement)
    tagged: {
      stale: 0,
      revalidate: 2592000,
      expire: 2592000,
    },
    // Time-sensitive listings (events, challenges, most-viewed gallery sections)
    hourly: {
      stale: 0,
      revalidate: 3600,
      expire: 86400,
    },
    // Search results — short TTL, no client stale window
    search: {
      stale: 0,
      revalidate: 300,
      expire: 3600,
    },
    // Homepage shell. `stale` is 5 minutes so the prerender can include it.
    // The server does not regenerate on a timer; expire the `home` tag to rerender.
    home: {
      stale: 300,
      revalidate: 2592000,
      expire: 2592000,
    },
    // High-traffic listing pages — SWR after tag invalidation
    eventsPage: {
      stale: 300,
      revalidate: 3600,
      expire: 2592000,
    },
    galleryPage: {
      stale: 300,
      revalidate: 3600,
      expire: 2592000,
    },
    challengesPage: {
      stale: 300,
      revalidate: 3600,
      expire: 2592000,
    },
    changelog: {
      stale: 300,
      revalidate: 3600,
      expire: 2592000,
    },
  },
  // Memory optimization for Webpack builds (production)
  experimental: {
    // Security-advisory upgrade reminders during next dev and next build.
    agentUpgrade: 'security',
    // TypeScript 7 dropped the compiler API Next used to load; use the tsc CLI instead.
    useTypeScriptCli: true,
    webpackMemoryOptimizations: true,
    optimizeCss: true,
    // App Router: inline imported CSS in HTML to avoid render-blocking stylesheet requests.
    inlineCss: true,
    staleTimes: {
      dynamic: 0,
      static: 30,
    },
  },
  images: {
    loader: 'custom',
    loaderFile: './src/utils/supabaseImageLoader.ts',
    // Steps between 256 and 640 so card/grid thumbs pick 384–512 instead of 640
    imageSizes: [16, 32, 48, 64, 96, 128, 192, 256, 320, 384, 480, 512],
    // Cap at the custom loader's max (2400). Default 3840 would only produce a
    // duplicate 2400 URL in srcset.
    // 704 sits between 640 and 750 so ~386px slots at 1.75 DPR (~675px) don't jump to 750.
    deviceSizes: [640, 704, 750, 828, 1080, 1200, 1920, 2048, 2400],
    // Cache transformed images for 31 days (reduces re-transformations)
    minimumCacheTTL: 2678400,
    // Single format reduces variants (Supabase auto-serves WebP via /render/image)
    formats: ['image/webp'],
    // 30 for blur placeholders, 60/80 for cards, 92 for heroes (passed to Supabase ?quality=)
    qualities: [30, 60, 75, 80, 92],
    remotePatterns: [
      {
        hostname: 'lpdjlhlslqtdswhnchmv.supabase.co',
      },
      {
        hostname: 'db.creativephotography.group',
      },
      {
        hostname: 'db-staging.creativephotography.group',
      },
      {
        hostname: 'cdn.discordapp.com',
      },
      {
        hostname: '*.googleusercontent.com',
      },
      {
        hostname: 'secure.meetupstatic.com',
      },
      {
        hostname: 'i.pravatar.cc',
      },
    ],
  },
  webpack(config) {
    // Next.js ships a default asset rule for SVGs. To let @svgr/webpack turn
    // SVG imports into React components we have to (1) exclude .svg from the
    // default rule and (2) add our own SVGR rule that still respects Next's
    // metadata/url resource queries.
    const fileLoaderRule = config.module.rules.find(
      (rule: { test?: { test?: (s: string) => boolean } }) =>
        rule?.test?.test?.('.svg'),
    );

    if (fileLoaderRule) {
      fileLoaderRule.exclude = /\.svg$/i;
    }

    const svgrOptions = {
      ref: true,
      svgo: false,
    };

    config.module.rules.push({
      test: /\.svg$/i,
      issuer: /\.[jt]sx?$/,
      resourceQuery: { not: [/__next_metadata__/, /url/] },
      use: [{ loader: '@svgr/webpack', options: svgrOptions }],
    });

    return config;
  },
  turbopack: {
    rules: {
      '*.svg': {
        loaders: [{ loader: '@svgr/webpack', options: { ref: true, svgo: false } }],
        as: '*.js',
      },
    },
  },
  async redirects() {
    return [
      {
        source: '/learn/interactives/thin-lens-rays',
        destination: '/learn/interactives/field-camera',
        permanent: true,
      },
    ];
  },
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: [
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
          // Note: CSP and HSTS should be configured at the hosting/CDN level (Cloudflare / reverse proxy)
          // Supabase /render/image default TTL is ~4h for user-photos; cpg-public heroes may differ.
          // Fix: Cloudflare Cache Rule on db.creativephotography.group — see infra/cloudflare-storage-cache.json
          // Verify: curl -sI "https://db.../render/image/public/user-photos/...?width=640" | grep -i cache
        ],
      },
    ];
  },
};

export default withBundleAnalyzer(nextConfig);
