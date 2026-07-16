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
    
    const body = await req.json();

    if (Array.isArray(body)) {
      // Bulk insert
      const batch = db.batch();
      const newIds: string[] = [];
      body.forEach((entry) => {
        const newEntryRef = db.collection('Companies').doc(cc).collection('JournalEntries').doc();
        batch.set(newEntryRef, {
          ...entry,
          created_at: FieldValue.serverTimestamp(),
          created_by: uid,
          creator_name: userData.name || (userData as any).user_name || '관리자'
        });
        newIds.push(newEntryRef.id);
      });
      await batch.commit();
      return NextResponse.json({ success: true, count: newIds.length, ids: newIds });
    } else {
      // Single insert
      const newEntryRef = db.collection('Companies').doc(cc).collection('JournalEntries').doc();
      
      await newEntryRef.set({
        ...body,
        created_at: FieldValue.serverTimestamp(),
        created_by: uid,
        creator_name: userData.name || (userData as any).user_name || '관리자'
      });

      return NextResponse.json({ success: true, id: newEntryRef.id });
    }
  } catch (error: any) {
    console.error('POST journal-entries API error:', error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
