import React from 'react';
import { getAdminDb } from '@/lib/firebase-admin';

interface JsonLdProps {
  lang: string;
}

export default async function JsonLd({ lang }: JsonLdProps) {
  let price = 10000;
  let contact = '+82-2-1234-5678';
  let email = 'contact@cobil-one.com';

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

  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Organization',
        '@id': 'https://cobil-one.com/#organization',
        name: 'COBIL-ONE',
        url: 'https://cobil-one.com',
        logo: 'https://cobil-one.com/logo.png',
        contactPoint: {
          '@type': 'ContactPoint',
          telephone: contact,
          contactType: 'customer service',
          email: email,
        },
      },
      {
        '@type': 'SoftwareApplication',
        '@id': 'https://cobil-one.com/#software',
        name: 'COBIL-ONE ERP',
        applicationCategory: 'BusinessApplication',
        operatingSystem: 'Any',
        offers: {
          '@type': 'Offer',
          price: price.toString(),
          priceCurrency: 'KRW',
        },
        description: 'Smart Material & SCM Solution',
      },
    ],
  };

  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
    />
  );
}
