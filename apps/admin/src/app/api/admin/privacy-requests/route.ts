import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { verifyAdmin, createErrorResponse, logAuditEvent } from '@/lib/auth/verifyAdmin';
import { checkRateLimit } from '@/lib/rateLimit';
import { z } from 'zod';
import {
  calculateDueAtIsoKST,
  buildSubjectRef,
  PrivacyRequestType,
  ReceivedVia,
} from '@/lib/privacy';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const CreateRequestSchema = z.object({
  company_code: z.string().trim().min(1, '고객사 코드를 입력해주세요.').max(50),
  type: z.enum(['ACCESS', 'CORRECTION', 'DELETION', 'SUSPENSION', 'WITHDRAW_CONSENT'] as const),
  subject_name: z.string().trim().min(1, '정보주체 이름을 입력해주세요.').max(50),
  subject_contact: z.string().trim().min(1, '연락처 또는 이메일을 입력해주세요.').max(100),
  received_via: z.enum(['EMAIL', 'SUPPORT'] as const).default('SUPPORT'),
  received_at: z.string().optional(),
  note: z.string().max(500).optional(),
});

export async function GET(request: NextRequest) {
  try {
    await verifyAdmin(request);
  } catch (caught: any) {
    const isForbidden = String(caught).includes('AUTH_FORBIDDEN');
    return createErrorResponse(isForbidden ? '권한이 없습니다.' : '인증에 실패했습니다.', isForbidden ? 403 : 401);
  }

  try {
    const { searchParams } = new URL(request.url);
    const filterCompanyCode = searchParams.get('company_code');
    const filterStatus = searchParams.get('status');
    const filterType = searchParams.get('type');

    let query: FirebaseFirestore.Query = adminDb.collection('PrivacyRequests');
    if (filterCompanyCode) {
      query = query.where('company_code', '==', filterCompanyCode);
    }
    if (filterStatus) {
      query = query.where('status', '==', filterStatus);
    }
    if (filterType) {
      query = query.where('type', '==', filterType);
    }

    const snap = await query.limit(200).get();
    const items = snap.docs.map((d) => ({ id: d.id, ...d.data() }));

    // Memory sort by due_at asc (due soonest first)
    items.sort((a: any, b: any) => {
      const at = a.due_at ? new Date(a.due_at).getTime() : 0;
      const bt = b.due_at ? new Date(b.due_at).getTime() : 0;
      return at - bt;
    });

    return NextResponse.json({ success: true, requests: items });
  } catch {
    return createErrorResponse('요청 목록 조회에 실패했습니다.', 500);
  }
}

export async function POST(request: NextRequest) {
  let adminSession;
  try {
    adminSession = await verifyAdmin(request);
  } catch (caught: any) {
    const isForbidden = String(caught).includes('AUTH_FORBIDDEN');
    return createErrorResponse(isForbidden ? '권한이 없습니다.' : '인증에 실패했습니다.', isForbidden ? 403 : 401);
  }

  const rateCheck = await checkRateLimit(`admin_privacy_create_${adminSession.uid}`, 30, 3600);
  if (!rateCheck.success) {
    return createErrorResponse('요청이 너무 많습니다. 잠시 후 다시 시도해주세요.', 429);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return createErrorResponse('요청 본문이 올바르지 않습니다.', 400);
  }

  const parsed = CreateRequestSchema.safeParse(body);
  if (!parsed.success) {
    return createErrorResponse('입력값이 올바르지 않습니다.', 400);
  }

  try {
    const companySnap = await adminDb.collection('Companies').doc(parsed.data.company_code).get();
    if (!companySnap.exists) {
      return createErrorResponse('존재하지 않는 고객사 코드입니다.', 404);
    }

    const subject_ref = buildSubjectRef(parsed.data.subject_name, parsed.data.subject_contact);
    const receivedDate = parsed.data.received_at ? new Date(parsed.data.received_at) : new Date();
    const received_at = receivedDate.toISOString();
    const due_at = calculateDueAtIsoKST(receivedDate);
    const nowIso = new Date().toISOString();

    const newDoc = {
      company_code: parsed.data.company_code,
      type: parsed.data.type as PrivacyRequestType,
      subject_ref,
      received_at,
      received_via: parsed.data.received_via as ReceivedVia,
      due_at,
      status: 'RECEIVED' as const,
      history: [
        {
          at: nowIso,
          by: adminSession.email || adminSession.uid,
          action: 'RECEIVED',
          note: parsed.data.note || '관리자 대리 접수',
        },
      ],
      created_at: nowIso,
      updated_at: nowIso,
    };

    const docRef = await adminDb.collection('PrivacyRequests').add(newDoc);

    await logAuditEvent('CREATE_PRIVACY_REQUEST', adminSession, {
      target_id: docRef.id,
      company_code: parsed.data.company_code,
      type: parsed.data.type,
    });

    return NextResponse.json({ success: true, request: { id: docRef.id, ...newDoc } });
  } catch {
    return createErrorResponse('개인정보 요구 접수에 실패했습니다.', 500);
  }
}
