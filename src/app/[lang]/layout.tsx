import React from 'react';
import { generateLocalizedMetadata } from '@/lib/seo/metadata';
import JsonLd from '@/components/seo/JsonLd';
import FaqJsonLd from '@/components/seo/FaqJsonLd';
import { SystemStatusProvider } from '@/components/providers/SystemStatusProvider';

export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }) {
  const resolvedParams = await params;
  return generateLocalizedMetadata(resolvedParams.lang, '');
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
    <SystemStatusProvider>
      <JsonLd lang={resolvedParams.lang} />
      <FaqJsonLd lang={resolvedParams.lang} />
      {children}
    </SystemStatusProvider>
  );
}
