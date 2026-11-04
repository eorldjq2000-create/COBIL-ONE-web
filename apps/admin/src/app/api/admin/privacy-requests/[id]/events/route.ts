import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { verifyAdmin, createErrorResponse, logAuditEvent } from '@/lib/auth/verifyAdmin';
import { checkRateLimit } from '@/lib/rateLimit';
import { z } from 'zod';
import {
  canTransition,
  validateHistoryAppendOnly,
  PrivacyHistoryItem,
  PrivacyRequestStatus,
} from '@/lib/privacy';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const EventSchema = z.object({
  next_status: z.enum(['FORWARDED', 'IN_PROGRESS', 'DONE', 'REJECTED'] as const),
  note: z.string().max(1000).optional(),
  result_note: z.string().max(1000).optional(),
});

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  let adminSession;
  try {
    adminSession = await verifyAdmin(request);
  } catch (caught: any) {
    const isForbidden = String(caught).includes('AUTH_FORBIDDEN');
    return createErrorResponse(isForbidden ? '권한이 없습니다.' : '인증에 실패했습니다.', isForbidden ? 403 : 401);
  }

  const rateCheck = await checkRateLimit(`admin_privacy_event_${adminSession.uid}`, 60, 3600);
  if (!rateCheck.success) {
    return createErrorResponse('요청이 너무 많습니다. 잠시 후 다시 시도해주세요.', 429);
  }

  const { id } = await params;
  if (!id) return createErrorResponse('요청 ID가 필요합니다.', 400);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return createErrorResponse('요청 본문이 올바르지 않습니다.', 400);
  }

  const parsed = EventSchema.safeParse(body);
  if (!parsed.success) {
    return createErrorResponse('입력값이 올바르지 않습니다.', 400);
  }

  try {
    const docRef = adminDb.collection('PrivacyRequests').doc(id);
    const docSnap = await docRef.get();
    if (!docSnap.exists) {
      return createErrorResponse('요청을 찾을 수 없습니다.', 404);
    }

    const currentData = docSnap.data() as {
      company_code: string;
      status: PrivacyRequestStatus;
      history?: PrivacyHistoryItem[];
      result_note?: string;
    };

    if (!canTransition(currentData.status, parsed.data.next_status)) {
      return createErrorResponse('허용되지 않는 상태 전이입니다.', 400);
    }

    const newHistoryItem: PrivacyHistoryItem = {
      at: new Date().toISOString(),
      by: adminSession.email || adminSession.uid,
      action: parsed.data.next_status,
      note: parsed.data.note || '',
    };

    const existingHistory = currentData.history || [];
    const newHistory = [...existingHistory, newHistoryItem];

    const validation = validateHistoryAppendOnly(existingHistory, newHistory);
    if (!validation.valid) {
      return createErrorResponse('이력 검증에 실패했습니다.', 400);
    }

    const updatePayload: Record<string, any> = {
      status: parsed.data.next_status,
      history: newHistory,
      updated_at: new Date().toISOString(),
    };

    if (parsed.data.result_note !== undefined) {
      updatePayload.result_note = parsed.data.result_note;
    }

    await docRef.update(updatePayload);

    await logAuditEvent('TRANSITION_PRIVACY_REQUEST', adminSession, {
      target_id: id,
      company_code: currentData.company_code,
      from: currentData.status,
      to: parsed.data.next_status,
    });

    return NextResponse.json({
      success: true,
      status: parsed.data.next_status,
      history: newHistory,
      result_note: updatePayload.result_note ?? currentData.result_note,
    });
  } catch {
    return createErrorResponse('상태 변경 처리에 실패했습니다.', 500);
  }
}
