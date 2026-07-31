import React from 'react';
import { generateLocalizedMetadata } from '@/lib/seo/metadata';
import JsonLd from '@/components/seo/JsonLd';
import FaqJsonLd from '@/components/seo/FaqJsonLd';

export async function generateMetadata({ params }: { params: { lang: string } }) {
  return generateLocalizedMetadata(params.lang, '');
}

export default function LangLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: { lang: string };
}) {
  return (
    <>
      <JsonLd lang={params.lang} />
      <FaqJsonLd lang={params.lang} />
      {children}
    </>
  );
}
