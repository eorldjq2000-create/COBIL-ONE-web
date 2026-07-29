import { NextResponse, NextRequest } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUser } from '@/lib/api-auth';
import { FieldValue } from 'firebase-admin/firestore';

export async function GET(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.error || !authResult.userData || !authResult.userData.company_code) {
      return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status || 401 });
    }

    const cc = authResult.userData.company_code;
    const db = getAdminDb();

    const snap = await db.collection('Companies').doc(cc).collection('JournalEntries').get();
    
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
    console.error('GET journal-entries API error:', error);
    return NextResponse.json({ error: error.message }, { status: 500 });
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
    
    // [멱등성 가드레일]: Idempotency-Key 확인
    const idempotencyKey = req.headers.get('Idempotency-Key');
    if (!idempotencyKey) {
      return NextResponse.json({ error: 'Idempotency-Key header is required' }, { status: 400 });
    }

    const idempotencyRef = db.collection('Companies').doc(cc).collection('IdempotentKeys').doc(idempotencyKey);
    
    const body = await req.json();

    const result = await db.runTransaction(async (transaction) => {
      // 1. 중복 요청 확인
      const ikeyDoc = await transaction.get(idempotencyRef);
      if (ikeyDoc.exists) {
        throw new Error('Already processed (idempotency hit)');
      }

      // 2. 키 잠금(등록)
      transaction.set(idempotencyRef, {
        createdAt: FieldValue.serverTimestamp(),
        api: 'journal-entries',
        uid
      });

      const newIds: string[] = [];

      if (Array.isArray(body)) {
        // Bulk insert
        body.forEach((entry) => {
          const newEntryRef = db.collection('Companies').doc(cc).collection('JournalEntries').doc();
          transaction.set(newEntryRef, {
            ...entry,
            created_at: FieldValue.serverTimestamp(),
            created_by: uid,
            creator_name: userData.name || (userData as any).user_name || '관리자'
          });
          newIds.push(newEntryRef.id);
        });
      } else {
        // Single insert
        const newEntryRef = db.collection('Companies').doc(cc).collection('JournalEntries').doc();
        transaction.set(newEntryRef, {
          ...body,
          created_at: FieldValue.serverTimestamp(),
          created_by: uid,
          creator_name: userData.name || (userData as any).user_name || '관리자'
        });
        newIds.push(newEntryRef.id);
      }

      return { success: true, count: newIds.length, ids: newIds, isArray: Array.isArray(body) };
    });

    if (result.isArray) {
      return NextResponse.json({ success: true, count: result.count, ids: result.ids });
    } else {
      return NextResponse.json({ success: true, id: result.ids[0] });
    }

  } catch (error: any) {
    console.error('POST journal-entries API error:', error);
    if (error.message === 'Already processed (idempotency hit)') {
      return NextResponse.json({ success: true, message: error.message }, { status: 200 });
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
