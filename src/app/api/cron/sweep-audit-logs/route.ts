import { NextResponse, NextRequest } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';

export async function GET(req: NextRequest) {
  try {
    // 🚨 [Phase 5] Vercel CRON_SECRET 검증 (무단 DB 삭제 방어)
    const authHeader = req.headers.get('authorization');
    if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
      return NextResponse.json({ error: 'Unauthorized: Invalid CRON_SECRET' }, { status: 401 });
    }

    const db = getAdminDb();
    const companiesSnapshot = await db.collection('Companies').get();

    let deletedCount = 0;
    const now = new Date();

    // 회사별로 보존 기한(TTL) 설정을 조회하여 만료된 SystemLogs 삭제
    for (const companyDoc of companiesSnapshot.docs) {
      const company_code = companyDoc.id;
      
      // 회사별 설정 또는 기본값 30일
      let retentionDays = 30;
      
      // (Optional) SystemSettings에서 회사별 retention 값을 읽어오는 로직이 추가될 수 있음
      // const settingsDoc = await db.collection('SystemSettings').doc(company_code).get();
      // if (settingsDoc.exists && settingsDoc.data()?.auditLogRetentionDays) {
      //   retentionDays = settingsDoc.data().auditLogRetentionDays;
      // }
      
      const expirationDate = new Date(now.getTime() - (retentionDays * 24 * 60 * 60 * 1000));
      
      // 오래된 로그 색출 (batch delete 제한: 500개)
      const logsRef = db.collection('SystemLogs');
      const oldLogsQuery = logsRef
        .where('company_code', '==', company_code)
        .where('created_at', '<', expirationDate)
        .limit(500);
        
      const oldLogsSnapshot = await oldLogsQuery.get();
      
      if (!oldLogsSnapshot.empty) {
        const batch = db.batch();
        oldLogsSnapshot.docs.forEach((doc) => {
          batch.delete(doc.ref);
          deletedCount++;
        });
        await batch.commit();
      }
    }

    return NextResponse.json({ success: true, deletedCount, message: `Successfully deleted ${deletedCount} old audit logs.` });
  } catch (error: any) {
    console.error('Sweep audit logs error:', error);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}
