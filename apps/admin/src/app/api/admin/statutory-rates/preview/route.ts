import { NextRequest, NextResponse } from 'next/server';
import { verifyAdmin, createErrorResponse } from '@/lib/auth/verifyAdmin';
import { generateStatutoryPreview } from '@/lib/statutory/preview';
import { StatutoryKindEnum } from '@/lib/statutory/validation';
import type { StatutoryKind } from '@/lib/statutory/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function getAuthErrorMessage(err: unknown): { error: string; status: number } {
  const str = String(err);
  if (str.includes('AUTH_FORBIDDEN')) return { error: 'AUTH_FORBIDDEN', status: 403 };
  if (str.includes('AUTH_MFA_REQUIRED')) return { error: 'AUTH_MFA_REQUIRED', status: 403 };
  if (str.includes('AUTH_MFA_ENROLL_REQUIRED')) return { error: 'AUTH_MFA_ENROLL_REQUIRED', status: 403 };
  if (str.includes('AUTH_')) return { error: 'AUTH_FAILED', status: 401 };
  return { error: 'INTERNAL_ERROR', status: 500 };
}

export async function POST(request: NextRequest) {
  try {
    await verifyAdmin(request);
  } catch (err: unknown) {
    const authErr = getAuthErrorMessage(err);
    return createErrorResponse(authErr.error, authErr.status);
  }

  try {
    const body = await request.json().catch(() => null);
    if (!body || !body.kind) {
      return createErrorResponse('INVALID_BODY: kind 필드가 필요합니다.', 400);
    }

    const kindParse = StatutoryKindEnum.safeParse(body.kind);
    if (!kindParse.success) {
      return createErrorResponse('INVALID_KIND: 지원되지 않는 요율 구분입니다.', 400);
    }

    const preview = generateStatutoryPreview(kindParse.data as StatutoryKind, body.payload);
    return NextResponse.json({
      success: true,
      kind: kindParse.data,
      preview,
    });
  } catch {
    return createErrorResponse('PREVIEW_FAILED: 미리보기 계산 중 서버 오류가 발생했습니다.', 500);
  }
}
