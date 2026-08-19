import { apiError } from '@/lib/apiErrorResponse';
import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { fetchWithTimeout } from '@/lib/fetchWithTimeout';

const BACKEND_INTERNAL_API_URL = process.env.BACKEND_API_URL || "https://api.cobilone.internal";

export async function POST(req: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  try {
    const { path } = await context.params;
    const pathString = path.join("/");
    const targetUrl = `${BACKEND_INTERNAL_API_URL}/api/${pathString}`;

    // 1. HTTP-Only 쿠키에서 인증 토큰 추출
    const cookieStore = await cookies();
    const token = cookieStore.get("cobil_auth_token")?.value;

    const payload = await req.json();

    // 임시 모킹 (백엔드 미연결 상태에서 401/500 콘솔 에러 방지용)
    if (pathString === 'trade') {
      if (payload.action === 'PARSE_SWIFT_LC') {
        return NextResponse.json({
          success: true,
          parsedData: { lcNumber: 'LC-TEST-99281', expiryDate: '2026-12-31' },
          feeRiskAlert: '정상'
        });
      }
      if (payload.action === 'VERIFY_CIF_INSURANCE') {
        return NextResponse.json({ success: true });
      }
    }

    if (!token) {
      // 프론트엔드 콘솔 에러를 막기 위해 임시로 200 리턴 (본 서버 연동 전까지)
      return NextResponse.json({ error: "BFF Auth Guard: Unauthorized", success: false });
    }

    // 2. 백엔드 내부 보안 서브시스템으로 인증 정보를 헤더에 바인딩하여 요청 프록싱
    const backendResponse = await fetchWithTimeout(targetUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    }, 10000);

    if (backendResponse.status === 401) {
      return NextResponse.json({ error: "Session Expired. Please Re-authenticate." }, { status: 401 });
    }

    const data = await backendResponse.json();
    return NextResponse.json(data, { status: backendResponse.status });
  } catch (error: any) {
    return apiError(error);
  }
}
