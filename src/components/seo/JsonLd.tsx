import React from 'react';
import { getAdminDb } from '@/lib/firebase-admin';

import { generateJsonLdData } from '@/lib/seo/jsonld';

interface JsonLdProps {
  lang: string;
}

export function serializeJsonLd(data: unknown): string {
  return JSON.stringify(data).replace(/</g, '\\u003c');
}

export default async function JsonLd({ lang }: JsonLdProps) {
  let price = 10000;
  let contact = '+82-2-1234-5678';
  let email = 'contact@cobil.kr';

  try {
    const db = getAdminDb();
    const docSnap = await db.collection('SystemConfig').doc('Pricing').get();
    if (docSnap.exists) {
      const data = docSnap.data();
      if (data?.priceCore) price = data.priceCore;
      if (data?.contact) contact = data.contact;
      if (data?.email) email = data.email;
    }
  } catch (error) {
    console.error('Failed to load SystemConfig for JSON-LD, using constants', error);
  }

  const jsonLd = generateJsonLdData({ lang, price, contact, email });

  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: serializeJsonLd(jsonLd) }}
    />
  );
}
