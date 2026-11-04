import { NextRequest, NextResponse } from 'next/server';
import { verifyAdmin, createErrorResponse } from '@/lib/auth/verifyAdmin';
import { checkRateLimit } from '@/lib/rateLimit';
import {
  listStatutoryVersions,
  publishStatutoryVersion,
  ALL_STATUTORY_KINDS,
} from '@/lib/statutory/service';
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

export async function GET(request: NextRequest) {
  try {
    await verifyAdmin(request);
  } catch (err: unknown) {
    const authErr = getAuthErrorMessage(err);
    return createErrorResponse(authErr.error, authErr.status);
  }

  try {
    const { searchParams } = new URL(request.url);
    const rawKind = searchParams.get('kind');

    if (!rawKind) {
      return NextResponse.json({
        success: true,
        supported_kinds: ALL_STATUTORY_KINDS,
      });
    }

    const kindParse = StatutoryKindEnum.safeParse(rawKind);
    if (!kindParse.success) {
      return createErrorResponse('INVALID_KIND: 지원되지 않는 요율 구분입니다.', 400);
    }

    const versions = await listStatutoryVersions(kindParse.data as StatutoryKind);
    return NextResponse.json({
      success: true,
      kind: kindParse.data,
      versions,
    });
  } catch {
    return createErrorResponse('FETCH_FAILED: 요율 버전 목록 조회 실패', 500);
  }
}

export async function POST(request: NextRequest) {
  let adminSession;
  try {
    adminSession = await verifyAdmin(request);
  } catch (err: unknown) {
    const authErr = getAuthErrorMessage(err);
    return createErrorResponse(authErr.error, authErr.status);
  }

  const rateCheck = await checkRateLimit(`statutory_pub_${adminSession.uid}`, 20, 60);
  if (!rateCheck.success) {
    return createErrorResponse('RATE_LIMIT_EXCEEDED: 잠시 후 다시 시도해주세요.', 429);
  }

  try {
    const body = await request.json().catch(() => null);
    if (!body) {
      return createErrorResponse('INVALID_BODY: JSON 본문이 필요합니다.', 400);
    }

    const result = await publishStatutoryVersion(adminSession, body);
    if (!result.success) {
      return createErrorResponse(result.error || 'PUBLISH_FAILED', result.status || 400);
    }

    return NextResponse.json(
      {
        success: true,
        version: result.version,
      },
      { status: 201 }
    );
  } catch {
    return createErrorResponse('PUBLISH_FAILED: 버전 발행 중 서버 오류가 발생했습니다.', 500);
  }
}
