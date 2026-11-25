import React from 'react';
import type { Viewport } from 'next';
import Script from 'next/script';
import { generateLocalizedMetadata } from '@/lib/seo/metadata';
import { mergeRootMetadata } from '@/lib/seo/rootMetadata';
import JsonLd from '@/components/seo/JsonLd';
import FaqJsonLd from '@/components/seo/FaqJsonLd';
import { SystemStatusProvider } from '@/components/providers/SystemStatusProvider';
import { ConfirmProvider } from '@/components/common/confirm/ConfirmProvider';
import AppRootShell from '@/components/layout/AppRootShell';
import { chosunGu } from '@/components/layout/rootFont';

export const viewport: Viewport = {
  themeColor: '#030304',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }) {
  const resolvedParams = await params;
  return mergeRootMetadata(generateLocalizedMetadata(resolvedParams.lang, ''));
}

export default async function LangLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ lang: string }>;
}) {
  const resolvedParams = await params;
  return (
    <html lang="ko" translate="no" className="notranslate" suppressHydrationWarning>
      <head>
        <meta name="google" content="notranslate" />
        {process.env.COBIL_LOCAL_MODE !== 'true' && (
          <Script src="https://cdn.portone.io/v2/browser-sdk.js" strategy="beforeInteractive" />
        )}
      </head>
      <body className={`notranslate font-sans min-h-screen bg-neutral-50 dark:bg-neutral-950 text-neutral-900 dark:text-neutral-50 antialiased ${chosunGu.variable}`}>
        <AppRootShell>
          <SystemStatusProvider>
            <ConfirmProvider>
              <JsonLd lang={resolvedParams.lang} />
              <FaqJsonLd lang={resolvedParams.lang} />
              {children}
            </ConfirmProvider>
          </SystemStatusProvider>
        </AppRootShell>
      </body>
    </html>
  );
}
