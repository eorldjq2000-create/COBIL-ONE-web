import { NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';

export const revalidate = 60; // 60초 캐싱 (Next.js 캐싱)

export async function GET() {
  try {
    const db = getAdminDb();
    const docRef = db.collection('SystemSettings').doc('FeatureFlags');
    const docSnap = await docRef.get();

    let data = {
      isAutoScrapingReady: false,
      isAutoPayReady: false,
    };

    if (docSnap.exists) {
      const docData = docSnap.data();
      if (docData) {
        data.isAutoScrapingReady = !!docData.isAutoScrapingReady;
        data.isAutoPayReady = !!docData.isAutoPayReady;
      }
    }

    return NextResponse.json(data, {
      status: 200,
      headers: {
        'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=120',
      },
    });
  } catch (error) {
    console.error('Failed to fetch feature flags:', error);
    // 에러 시 폴백(fallback)으로 false 반환하여 랜딩페이지 깨짐 방지
    return NextResponse.json(
      { isAutoScrapingReady: false, isAutoPayReady: false },
      { 
        status: 200, 
        headers: { 'Cache-Control': 'no-store' } 
      }
    );
  }
}

