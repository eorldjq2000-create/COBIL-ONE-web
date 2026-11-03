import { apiError } from '@/lib/apiErrorResponse';
import { NextResponse, NextRequest } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUser } from '@/lib/api-auth';
import { checkWritePermission } from '@/utils/permissions';
import { ClientPayloadSchema, assertBalanced } from '@/validators/journalEntry.schema';
import { getPostingMode, resolveEntryStatus } from '@/lib/finance/postingMode';
import { AccountingMonthLockedError } from '@/lib/finance/monthLock';
import { branchScope } from '@/lib/branch/branchScope';
import { readBranchSwitch, scopeAdminQuery, filterByScope } from '@/lib/branch/serverScope';
import { runJournalEntryTransaction } from '@/services/finance/journalEntries/createJournalEntries';

export async function GET(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.error || !authResult.userData || !authResult.userData.company_code) {
      return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status || 401 });
    }

    const cc = authResult.userData.company_code;
    const db = getAdminDb();
    const { searchParams } = new URL(req.url);
    const limitCount = Math.min(Math.max(parseInt(searchParams.get('limit') || '500', 10), 1), 2000);
    const startDate = searchParams.get('startDate');
    const endDate = searchParams.get('endDate');

    const switchOn = await readBranchSwitch(db, cc);
    const scope = branchScope(authResult.userData, switchOn);

    let journalQuery: FirebaseFirestore.Query = db.collection('Companies').doc(cc).collection('JournalEntries');

    if (startDate) {
      journalQuery = journalQuery.where('date', '>=', startDate);
    }
    if (endDate) {
      journalQuery = journalQuery.where('date', '<=', endDate);
    }

    journalQuery = scopeAdminQuery(journalQuery, scope);

    const snap = await journalQuery
      .orderBy('date', 'desc')
      .limit(limitCount)
      .get()
      .catch(async () => {
        let fallbackQuery: FirebaseFirestore.Query = db.collection('Companies').doc(cc).collection('JournalEntries');
        fallbackQuery = scopeAdminQuery(fallbackQuery, scope);
        return fallbackQuery.limit(limitCount).get();
      });
    
    // We cannot send Timestamp objects directly via JSON. We need to convert them.
    const rawEntries = snap.docs.map(doc => {
      const data = doc.data();
      return {
        id: doc.id,
        branch_uid: data.branch_uid,
        ...data,
        created_at: data.created_at?.toDate ? data.created_at.toDate().toISOString() : data.created_at
      };
    });
    const entries = filterByScope(rawEntries, scope);

    return NextResponse.json({ entries });
  } catch (error: any) {
    return apiError(error, '전표 조회 중 서버 오류가 발생했습니다.', 500);
  }
}

export async function POST(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.error || !authResult.userData || !authResult.userData.company_code) {
      return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status || 401 });
    }

    const cc = authResult.userData.company_code;
    const uid = authResult.uid;
    const userData = authResult.userData;
    const db = getAdminDb();

    // 기록/수정 작업은 canWriteFinance 필수 — 매트릭스 기반 서버 검증
    const canWrite = await checkWritePermission(uid, cc, 'canWriteFinance', db);
    if (!canWrite) {
      return NextResponse.json({ error: '재무/회계 쓰기 권한이 없습니다. (권한: canWriteFinance)' }, { status: 403 });
    }
    // [멱등성 가드레일]: Idempotency-Key 확인
    const idempotencyKey = req.headers.get('Idempotency-Key');
    if (!idempotencyKey) {
      return NextResponse.json({ error: 'Idempotency-Key header is required' }, { status: 400 });
    }

    const idempotencyRef = db.collection('Companies').doc(cc).collection('IdempotentKeys').doc(idempotencyKey);
    
    let body = await req.json();
    
    // 🚀 [Phase 5] 페이로드 Zod 검증 (오프라인 큐 변조 차단, 클라이언트 전용 스키마 strict 검증)
    const validationResult = ClientPayloadSchema.safeParse(body);
    if (!validationResult.success) {
      console.warn('Zod validation failed:', validationResult.error.format());
      return NextResponse.json({ 
        error: 'Invalid payload: Data tampering detected or incorrect format',
        details: validationResult.error.format()
      }, { status: 400 });
    }
    
    // 검증된 깨끗한 데이터로 치환 (정제)
    body = validationResult.data;

    // lines 가 있으면 Σdebit == Σcredit == total_amount 가 아니면 400 + 쓰기 0회
    const entriesToCheck = Array.isArray(body) ? body : [body];
    for (const entry of entriesToCheck) {
      if (entry.lines !== undefined && entry.lines !== null) {
        try {
          assertBalanced(entry);
        } catch {
          return NextResponse.json(
            { error: '차변과 대변 합계가 일치하지 않습니다.' },
            { status: 400 }
          );
        }
      }
    }

    const { searchParams } = new URL(req.url);
    const isExcelOrigin = searchParams.get('origin') === 'excel';
    const postingMode = await getPostingMode(db, cc);
    const resolvedStatus = resolveEntryStatus(postingMode, isExcelOrigin ? 'AUTO' : 'MANUAL');

    const result = await runJournalEntryTransaction(db, {
      cc,
      uid,
      userData,
      idempotencyRef,
      body,
      entriesToCheck,
      resolvedStatus,
    });

    if (result.isArray) {
      return NextResponse.json({ success: true, count: result.count, ids: result.ids });
    } else {
      return NextResponse.json({ success: true, id: result.ids[0] });
    }

  } catch (error: any) {
    console.error('POST journal-entries API error:', error);
    if (error instanceof AccountingMonthLockedError || error?.code === 'ACCOUNTING_MONTH_LOCKED') {
      return NextResponse.json(
        { error: `${error.month}은 회계 마감된 달입니다`, code: 'ACCOUNTING_MONTH_LOCKED' },
        { status: 409 }
      );
    }
    if (typeof error?.message === 'string' && error.message.startsWith('{') && error.message.includes('Already processed')) {
      const parsed = JSON.parse(error.message);
      if (parsed.isArray) {
        return NextResponse.json({ success: true, bypassed: true, count: parsed.ids.length, ids: parsed.ids }, { status: 200 });
      } else {
        return NextResponse.json({ success: true, bypassed: true, id: parsed.ids[0] }, { status: 200 });
      }
    }
    if (error?.message === 'Already processed (idempotency hit)') {
      return NextResponse.json({ success: true, bypassed: true, message: 'Already processed (idempotency hit)' }, { status: 200 });
    }
    return apiError(error, '분개 전표 저장 중 오류가 발생했습니다.');
  }
}
