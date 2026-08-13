import { NextResponse } from 'next/server';
import { generateSalesSnapshot } from '@/services/sales-snapshot.service';
import { adminDb } from '@/lib/firebase-admin';

export const maxDuration = 60; // Vercel Hobby/Pro Max Duration
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const authHeader = request.headers.get('authorization');
    if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
      return new NextResponse('Unauthorized', { status: 401 });
    }

    // Get current KST date
    const now = new Date();
    const kstOffset = 9 * 60 * 60 * 1000;
    const kstDate = new Date(now.getTime() + kstOffset);
    
    // We want to generate the snapshot for the current month
    // Or previous month if it's the 1st day of the month
    // To be safe and idempotent, we just generate for the current month in KST
    const year = kstDate.getUTCFullYear();
    const month = String(kstDate.getUTCMonth() + 1).padStart(2, '0');
    const targetMonth = `${year}-${month}`;

    const companiesSnap = await adminDb.collection('Companies').get();
    
    const results = [];
    for (const doc of companiesSnap.docs) {
      const company_code = doc.id;
      try {
        await generateSalesSnapshot(company_code, targetMonth);
        results.push({ company: company_code, status: 'success' });
      } catch (err: any) {
        console.error(`[SalesSnapshot] Error for ${company_code}:`, err);
        results.push({ company: company_code, status: 'error', error: err.message });
      }
    }

    return NextResponse.json({ success: true, targetMonth, results });
  } catch (error: any) {
    console.error('[SalesSnapshot Cron Error]', error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
