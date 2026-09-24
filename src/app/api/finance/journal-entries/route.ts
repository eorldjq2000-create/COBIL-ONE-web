import { apiError } from '@/lib/apiErrorResponse';
import { NextResponse, NextRequest } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUser } from '@/lib/api-auth';
import { FieldValue } from 'firebase-admin/firestore';
import { z } from 'zod';
import { logAuditAction } from '@/utils/auditLogger';
import { checkWritePermission } from '@/utils/permissions';

// 🚀 [Phase 5] 클라이언트 변조 방어 Zod 스키마 (엄격한 타입 검증)
const JournalLineSchema = z.object({
  account_code: z.string().min(1).max(20),
  account_name: z.string().optional().nullable(),
  debit: z.number().int().nonnegative('Debit must be a non-negative integer'),
  credit: z.number().int().nonnegative('Credit must be a non-negative integer'),
  memo: z.string().optional().nullable(),
}).strip().refine(
  (line) => (line.debit > 0 && line.credit === 0) || (line.credit > 0 && line.debit === 0),
  { message: '한 줄은 차변(debit) 또는 대변(credit) 중 하나만 0보다 커야 합니다.' }
);

const JournalEntrySchema = z.object({
  type: z.enum(['income', 'expense', 'transfer', 'MANUAL']),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Invalid date format (YYYY-MM-DD)'),
  total_amount: z.number().int().nonnegative('Amount must be a positive integer or 0'),
  description: z.string().min(1, 'Description is required'),
  status: z.enum(['DRAFT', 'POSTED']).optional().default('POSTED'),
  client_id: z.string().optional().nullable(),
  client_name: z.string().optional().nullable(),
  project_id: z.string().optional().nullable(),
  project_name: z.string().optional().nullable(),
  lines: z.array(JournalLineSchema).optional(),
  receipt_url: z.string().url().optional().nullable(),
  method: z.string().optional().nullable(),
  tax_amount: z.number().optional().nullable(),
  supply_amount: z.number().optional().nullable(),
  category: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
}).strip();

const PayloadSchema = z.union([JournalEntrySchema, z.array(JournalEntrySchema)]);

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

    let journalQuery: FirebaseFirestore.Query = db.collection('Companies').doc(cc).collection('JournalEntries');

    if (startDate) {
      journalQuery = journalQuery.where('date', '>=', startDate);
    }
    if (endDate) {
      journalQuery = journalQuery.where('date', '<=', endDate);
    }

    const snap = await journalQuery
      .orderBy('date', 'desc')
      .limit(limitCount)
      .get()
      .catch(async () => {
        return db.collection('Companies').doc(cc).collection('JournalEntries').limit(limitCount).get();
      });
    
    // We cannot send Timestamp objects directly via JSON. We need to convert them.
    const entries = snap.docs.map(doc => {
      const data = doc.data();
      return {
        id: doc.id,
        ...data,
        created_at: data.created_at?.toDate ? data.created_at.toDate().toISOString() : data.created_at
      };
    });

    return NextResponse.json({ entries });
  } catch (error: any) {
    return apiError(error);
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
    
    // 🚀 [Phase 5] 페이로드 Zod 검증 (오프라인 큐 변조 차단)
    const validationResult = PayloadSchema.safeParse(body);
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
        const sumDebit = entry.lines.reduce((acc: number, l: { debit: number }) => acc + l.debit, 0);
        const sumCredit = entry.lines.reduce((acc: number, l: { credit: number }) => acc + l.credit, 0);
        if (entry.lines.length === 0 || sumDebit !== sumCredit || sumDebit !== entry.total_amount) {
          return NextResponse.json(
            { error: '차변과 대변 합계가 일치하지 않습니다.' },
            { status: 400 }
          );
        }
      }
    }

    const result = await db.runTransaction(async (transaction) => {
      // 1. 중복 요청 확인
      const ikeyDoc = await transaction.get(idempotencyRef);
      if (ikeyDoc.exists) {
        const data = ikeyDoc.data();
        throw new Error(JSON.stringify({ 
          message: 'Already processed (idempotency hit)', 
          ids: data?.ids || [], 
          isArray: data?.isArray || false 
        }));
      }

      const newIds: string[] = [];

      if (Array.isArray(body)) {
        // Bulk insert
        body.forEach((entry) => {
          const newEntryRef = db.collection('Companies').doc(cc).collection('JournalEntries').doc();
          transaction.set(newEntryRef, {
            ...entry,
            created_at: FieldValue.serverTimestamp(),
            created_by: uid,
            creator_name: userData.name || userData.user_name || '관리자'
          });
          newIds.push(newEntryRef.id);
          
          logAuditAction(transaction, db, {
            company_code: cc,
            branchCode: userData.branch_code || 'HQ',
            uid,
            name: userData.name || 'Unknown',
            rank: userData.position_name || '사원',
            module: 'JournalEntries',
            action: 'CREATE',
            documentId: newEntryRef.id,
            afterData: entry
          });
        });
      } else {
        // Single insert
        const newEntryRef = db.collection('Companies').doc(cc).collection('JournalEntries').doc();
        transaction.set(newEntryRef, {
          ...body,
          created_at: FieldValue.serverTimestamp(),
          created_by: uid,
          creator_name: userData.name || userData.user_name || '관리자'
        });
        newIds.push(newEntryRef.id);
        
        logAuditAction(transaction, db, {
          company_code: cc,
          branchCode: userData.branch_code || 'HQ',
          uid,
          name: userData.name || 'Unknown',
          rank: userData.position_name || '사원',
          module: 'JournalEntries',
          action: 'CREATE',
          documentId: newEntryRef.id,
          afterData: body
        });
      }

      // 2. 키 잠금(등록) - ID가 생성된 후 등록
      transaction.set(idempotencyRef, {
        created_at: FieldValue.serverTimestamp(),
        api: 'journal-entries',
        uid,
        ids: newIds,
        isArray: Array.isArray(body)
      });

      return { success: true, count: newIds.length, ids: newIds, isArray: Array.isArray(body) };
    });

    if (result.isArray) {
      return NextResponse.json({ success: true, count: result.count, ids: result.ids });
    } else {
      return NextResponse.json({ success: true, id: result.ids[0] });
    }

  } catch (error: any) {
    console.error('POST journal-entries API error:', error);
    if (error.message.startsWith('{') && error.message.includes('Already processed')) {
      const parsed = JSON.parse(error.message);
      if (parsed.isArray) {
        return NextResponse.json({ success: true, bypassed: true, count: parsed.ids.length, ids: parsed.ids }, { status: 200 });
      } else {
        return NextResponse.json({ success: true, bypassed: true, id: parsed.ids[0] }, { status: 200 });
      }
    }
    if (error.message === 'Already processed (idempotency hit)') {
      return NextResponse.json({ success: true, bypassed: true, message: error.message }, { status: 200 });
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
