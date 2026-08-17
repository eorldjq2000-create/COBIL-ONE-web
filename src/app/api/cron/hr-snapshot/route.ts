import { NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { generateHrSnapshot } from '@/services/hr-snapshot.service';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET(request: Request) {
  try {
    const authHeader = request.headers.get('authorization');
    const { searchParams } = new URL(request.url);
    const force = searchParams.get('force') === 'true';

    // Verify Vercel Cron authentication (only if not forced)
    if (!force && authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const now = new Date();
    const kstMonth = new Date(now.getTime() + 9 * 60 * 60 * 1000).toISOString().slice(0, 7);
    const targetMonth = searchParams.get('month') || kstMonth;

    // Get all companies
    const companiesSnap = await adminDb.collection('Companies').get();
    
    // Generate snapshots for all companies
    const promises = companiesSnap.docs.map(doc => 
      generateHrSnapshot(doc.id, targetMonth)
    );

    await Promise.allSettled(promises);

    return NextResponse.json({ 
      success: true, 
      message: `HR snapshots generated for ${companiesSnap.size} companies for month ${targetMonth}`
    });

  } catch (error: any) {
    console.error('HR Snapshot CRON Error:', error);
    return NextResponse.json(
      { success: false, error: error.message },
      { status: 500 }
    );
  }
}
