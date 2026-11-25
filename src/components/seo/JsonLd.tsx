import React from 'react';
import { getAdminDb } from '@/lib/firebase-admin';

import { generateJsonLdData } from '@/lib/seo/jsonld';
import { isLocalInstallMode } from '@/lib/local/localMode';

interface JsonLdProps {
  lang: string;
}

export function serializeJsonLd(data: unknown): string {
  return JSON.stringify(data).replace(/</g, '\\u003c');
}

export default async function JsonLd({ lang }: JsonLdProps) {
  let price = 10000;
  const email = 'codingbuilder@cobil.kr';

  if (!isLocalInstallMode()) {
    try {
      const db = getAdminDb();
      const docSnap = await db.collection('SystemConfig').doc('Pricing').get();
      if (docSnap.exists) {
        const data = docSnap.data();
        if (data?.priceCore) price = data.priceCore;
      }
    } catch (error) {
      console.error('Failed to load SystemConfig for JSON-LD, using constants', error);
    }
  }

  const jsonLd = generateJsonLdData({ lang, price, email });

  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: serializeJsonLd(jsonLd) }}
    />
  );
}
