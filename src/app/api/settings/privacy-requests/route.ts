import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUser } from '@/lib/api-auth';
import { z } from 'zod';
import {
  calculateDueAtIsoKST,
  buildSubjectRef,
  PrivacyRequestType,
} from '@/lib/privacy';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const CustomerCreateSchema = z.object({
  type: z.enum(['ACCESS', 'CORRECTION', 'DELETION', 'SUSPENSION', 'WITHDRAW_CONSENT'] as const),
  subject_name: z.string().trim().min(1, '정보주체 이름을 입력해주세요.').max(50),
  subject_contact: z.string().trim().min(1, '연락처 또는 이메일을 입력해주세요.').max(100),
  note: z.string().max(500).optional(),
});

export async function GET(request: NextRequest) {
  try {
    const auth = await verifyUser(request);
    if (auth.error || !auth.uid || !auth.userData) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: auth.status || 401 });
    }

    const { role, company_code } = auth.userData;
    if (role !== 'master' && role !== 'admin') {
      return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });
    }

    if (!company_code) {
      return NextResponse.json({ error: 'COMPANY_CODE_REQUIRED' }, { status: 400 });
    }

    const adminDb = getAdminDb();
    const snap = await adminDb
      .collection('PrivacyRequests')
      .where('company_code', '==', company_code)
      .get();

    const items = snap.docs.map((d) => ({ id: d.id, ...d.data() }));

    // Memory sort by received_at desc
    items.sort((a: any, b: any) => {
      const at = a.received_at ? new Date(a.received_at).getTime() : 0;
      const bt = b.received_at ? new Date(b.received_at).getTime() : 0;
      return bt - at;
    });

    return NextResponse.json({ success: true, requests: items });
  } catch {
    return NextResponse.json({ error: 'FAILED_TO_FETCH_PRIVACY_REQUESTS' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await verifyUser(request);
    if (auth.error || !auth.uid || !auth.userData) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: auth.status || 401 });
    }

    const { role, company_code, email } = auth.userData;
    if (role !== 'master' && role !== 'admin') {
      return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });
    }

    if (!company_code) {
      return NextResponse.json({ error: 'COMPANY_CODE_REQUIRED' }, { status: 400 });
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: 'INVALID_JSON_BODY' }, { status: 400 });
    }

    const parsed = CustomerCreateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'INVALID_REQUEST_PARAMETERS' }, { status: 400 });
    }

    const subject_ref = buildSubjectRef(parsed.data.subject_name, parsed.data.subject_contact);
    const now = new Date();
    const nowIso = now.toISOString();
    const due_at = calculateDueAtIsoKST(now);

    const newDoc = {
      company_code,
      type: parsed.data.type as PrivacyRequestType,
      subject_ref,
      received_at: nowIso,
      received_via: 'CUSTOMER_ADMIN' as const,
      due_at,
      status: 'RECEIVED' as const,
      history: [
        {
          at: nowIso,
          by: email || auth.uid,
          action: 'RECEIVED',
          note: parsed.data.note || '고객사 관리자 접수',
        },
      ],
      created_at: nowIso,
      updated_at: nowIso,
    };

    const adminDb = getAdminDb();
    const docRef = await adminDb.collection('PrivacyRequests').add(newDoc);

    return NextResponse.json({ success: true, request: { id: docRef.id, ...newDoc } });
  } catch {
    return NextResponse.json({ error: 'FAILED_TO_CREATE_PRIVACY_REQUEST' }, { status: 500 });
  }
}
