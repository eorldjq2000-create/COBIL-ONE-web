import { apiError } from '@/lib/apiErrorResponse';
import { NextResponse, NextRequest } from 'next/server';
import { isAuthorizedCron } from '@/lib/cronAuth';
import { getAdminDb } from '@/lib/firebase-admin';
import { withCronRun } from '@/lib/cron/withCronRun';

async function handleGet(req: NextRequest) {
  try {
    if (!isAuthorizedCron(req)) {
      return NextResponse.json({ error: 'Unauthorized: Invalid CRON_SECRET' }, { status: 401 });
    }

    const db = getAdminDb();
    const companiesSnapshot = await db.collection('Companies').get();

    let deletedCount = 0;
    const now = new Date();

    for (const companyDoc of companiesSnapshot.docs) {
      const company_code = companyDoc.id;
      let retentionDays = 30;
      const expirationDate = new Date(now.getTime() - (retentionDays * 24 * 60 * 60 * 1000));
      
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
    return apiError(error);
  }
}

export const GET = withCronRun('sweep-audit-logs', handleGet);
