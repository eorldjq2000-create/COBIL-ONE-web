import { NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { buildPublicSiteConfig, PUBLIC_SITE_CONFIG_FALLBACK } from '@/lib/public/siteConfig';

export const revalidate = 60;

export async function GET() {
  try {
    const db = getAdminDb();
    const snap = await db.collection('SystemConfig').doc('Pricing').get();
    const config = buildPublicSiteConfig(snap.exists ? snap.data() : null);

    return NextResponse.json(config, {
      status: 200,
      headers: {
        'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=120',
        'Access-Control-Allow-Origin': '*',
      },
    });
  } catch (error) {
    console.error('Failed to fetch site config:', error);
    return NextResponse.json(PUBLIC_SITE_CONFIG_FALLBACK, {
      status: 200,
      headers: {
        'Cache-Control': 'no-store',
        'Access-Control-Allow-Origin': '*',
      },
    });
  }
}
