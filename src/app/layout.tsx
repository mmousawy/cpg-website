import type { Metadata } from 'next';
import { Geist, Geist_Mono, Roboto } from 'next/font/google';
import localFont from 'next/font/local';
import { Suspense } from 'react';

import VercelAnalytics from '@/components/analytics/VercelAnalytics';

import AppProvidersTree from '@/components/layout/AppProvidersTree';
import ClientShellExtras from '@/components/layout/ClientShellExtras';
import DocumentBootScripts from '@/components/layout/DocumentBootScripts';
import NavigationProgress from '@/components/layout/NavigationProgress';
import ThemeProviderShell from '@/app/providers/ThemeProvider';
import JsonLd from '@/components/shared/JsonLd';
import { socialLinks } from '@/config/socials';
import { defaultOgImage, defaultTwitterImage, getAbsoluteUrl, siteConfig, truncateDescription } from '@/utils/metadata';
import { getSupabaseApiHost } from '@/utils/supabaseHosts';

import './globals.css';

const geistSans = Geist({
  variable: '--font-geist-sans',
  subsets: ['latin'],
  display: 'swap',
  preload: false,
  adjustFontFallback: true,
});

const geistMono = Geist_Mono({
  variable: '--font-geist-mono',
  subsets: ['latin'],
  display: 'swap',
  preload: false,
});

const roboto = Roboto({
  variable: '--font-roboto',
  subsets: ['latin'],
  weight: ['400', '500'],
  display: 'swap',
  preload: false,
});

const cheriaHeading = localFont({
  src: '../../public/cheria-bold.woff2',
  variable: '--font-cheria-heading',
  weight: '400 700',
  display: 'swap',
  preload: true,
});

export const metadata: Metadata = {
  metadataBase: new URL(siteConfig.url),
  applicationName: siteConfig.name,
  icons: {
    icon: [
      { url: '/favicon.ico', sizes: '48x48', type: 'image/x-icon' },
    ],
    apple: '/apple-icon.png',
  },
  title: {
    default: siteConfig.name,
    template: '%s - Creative Photography Group',
  },
  description: truncateDescription(siteConfig.description),
  keywords: ['photography', 'photography meetups', 'photo walks', 'Netherlands', 'creative photography', 'photography community'],
  openGraph: {
    type: 'website',
    locale: 'en_US',
    url: siteConfig.url,
    siteName: siteConfig.name,
    title: siteConfig.name,
    description: truncateDescription(siteConfig.description),
    images: [
      {
        url: getAbsoluteUrl(defaultOgImage),
        width: 1200,
        height: 630,
        alt: siteConfig.name,
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: siteConfig.name,
    description: truncateDescription(siteConfig.description),
    images: [getAbsoluteUrl(defaultTwitterImage)],
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-video-preview': -1,
      'max-image-preview': 'large',
      'max-snippet': -1,
    },
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const supabasePreconnectHost = getSupabaseApiHost();

  return (
    <html
      lang="en"
      suppressHydrationWarning
      className="h-full overflow-x-clip"
    >
      <head>
        {supabasePreconnectHost ? (
          <link
            rel="preconnect"
            href={`https://${supabasePreconnectHost}`}
            crossOrigin="anonymous"
          />
        ) : null}
        <meta
          name="apple-mobile-web-app-title"
          content="Creative Photography Group"
        />
      </head>
      <body
        className={`${geistSans.variable} ${geistMono.variable} ${cheriaHeading.variable} ${roboto.variable} h-full overflow-x-clip bg-background font-geist text-foreground antialiased`}
      >
        <DocumentBootScripts />
        <JsonLd
          data={[
            {
              '@context': 'https://schema.org',
              '@type': 'WebSite',
              name: siteConfig.name,
              alternateName: ['Creative Photography Group', 'CPG'],
              url: siteConfig.url,
              description: siteConfig.description,
              publisher: {
                '@type': 'Organization',
                name: siteConfig.name,
                url: siteConfig.url,
                logo: {
                  '@type': 'ImageObject',
                  url: getAbsoluteUrl('/opengraph-image.jpg'),
                },
                sameAs: socialLinks.map((s) => s.url),
              },
            },
          ]}
        />
        <Suspense
          fallback={null}
        >
          <NavigationProgress />
        </Suspense>
        <ClientShellExtras />
        <ThemeProviderShell>
          <AppProvidersTree>
            {children}
          </AppProvidersTree>
        </ThemeProviderShell>
        <VercelAnalytics />
      </body>
    </html>
  );
}
