import { NextRequest, NextResponse } from "next/server";
import { authService } from "@/services/auth.service";
import { isDummyAdmin } from "@/lib/firebase-admin";
import { z } from "zod";
import { checkRateLimit } from "@/lib/rateLimit";
import { isAllowedOrigin } from "@/lib/security/originGuard";
import { recordLoginIfFresh } from "@/lib/audit/accessLog";
import { verifyFirebaseIdToken } from "@/lib/verify-firebase-token";
import { isPortalClaim } from "@/lib/portal/portalClaim";

const sessionSchema = z.object({
  idToken: z.string().optional(), token: z.string().optional(),
}).refine(data => data.idToken || data.token, { message: "idToken 또는 token 필드가 필요합니다." });

function decodeTokenPayload(token: string): Record<string, any> | null {
  try {
    const parts = token.split('.');
    if (parts.length < 2) return null;
    return JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
  } catch {
    return null;
  }
}

function decodeTokenSubject(token: string): string | null {
  const payload = decodeTokenPayload(token);
  return payload ? (payload.email || payload.sub || payload.user_id || null) : null;
}

export async function POST(request: NextRequest) {
  try {
    const ip = request.headers.get('x-forwarded-for')?.split(',')[0].trim() || '127.0.0.1';

    // 1단계: Firebase Admin 초기화 미완료(dummyCredential) 조기 반환 (503 Service Unavailable)
    if (isDummyAdmin) {
      console.error("[AUTH_SESSION_503] Firebase Admin 환경 변수가 설정되지 않았습니다.");
      return NextResponse.json(
        {
          error: "SERVICE_UNAVAILABLE",
          code: "FIREBASE_ADMIN_UNINITIALIZED",
          message: "서버 인증 서비스가 준비되지 않았습니다. 관리자 환경 변수(FIREBASE_PRIVATE_KEY)를 확인해 주세요.",
        },
        { status: 503 }
      );
    }

    // 2단계: CSRF 엄격 검증 유지 (비인증/외부 크롤러 요청 403 Forbidden 차단)
    const origin = request.headers.get("origin") || request.headers.get("referer");
    const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";

    if (!isAllowedOrigin(origin, siteUrl)) {
      console.warn(`[CSRF_BLOCKED] 허용되지 않은 Origin 요청 차단: ${origin}`);
      return NextResponse.json(
        { error: "FORBIDDEN", code: "CSRF_BLOCKED", message: "허용되지 않은 출처의 요청입니다." },
        { status: 403 }
      );
    }

    // 3단계: 요청 바디 파싱 (400 Bad Request)
    const body = await request.json().catch(() => null);
    if (!body) {
      console.error("[AUTH_SESSION_400] 요청 바디 데이터 파싱 실패");
      return NextResponse.json(
        { error: "BAD_REQUEST", code: "INVALID_JSON", message: "유효한 JSON 요청 바디가 필요합니다." },
        { status: 400 }
      );
    }

    const parseResult = sessionSchema.safeParse(body);
    if (!parseResult.success) {
      console.error("[AUTH_SESSION_400] Zod 파싱 실패:", parseResult.error.format());
      return NextResponse.json(
        { error: "BAD_REQUEST", code: "MISSING_TOKEN", message: "idToken 또는 token 필드가 필요합니다." },
        { status: 400 }
      );
    }

    const authToken = parseResult.data.idToken || parseResult.data.token;

    // 4단계: Firebase 세션 쿠키 발급 시도 (토큰 만료/오류 시 401 Unauthorized 분기)
    try {
      let isPortal = false;
      const projectId = process.env.FIREBASE_PROJECT_ID || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || '';
      try {
        const decoded = await verifyFirebaseIdToken(authToken!, projectId);
        isPortal = isPortalClaim(decoded);
      } catch {
        const payload = decodeTokenPayload(authToken!);
        isPortal = isPortalClaim(payload);
      }
      if (isPortal) {
        return NextResponse.json(
          { error: "PORTAL_ACCOUNT", code: "PORTAL_ACCOUNT", message: "포털 계정은 내부 세션을 생성할 수 없습니다." },
          { status: 403 }
        );
      }

      const { sessionCookie, expiresIn } = await authService.createSessionCookie(authToken!);
      await recordLoginIfFresh(authToken!, request);
      const response = NextResponse.json(
        { success: true, message: "세션이 성공적으로 생성되었습니다." },
        { status: 200 }
      );

      response.cookies.set("session", sessionCookie, {
        maxAge: expiresIn / 1000,
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        path: "/",
        sameSite: "lax",
      });

      return response;
    } catch (authError: any) {
      console.error("[AUTH_SESSION_401] 토큰 검증 및 세션 쿠키 생성 실패:", authError?.message || authError);

      const key = decodeTokenSubject(authToken!) || `ip_${ip}`;
      const rateLimit = await checkRateLimit(`session_fail_${key}`, 10, 900);
      if (!rateLimit.success) {
        return NextResponse.json(
          { error: "로그인 실패가 너무 많습니다. 15분 후 다시 시도해주세요." },
          { status: 429 }
        );
      }

      return NextResponse.json(
        {
          error: "UNAUTHORIZED",
          code: "INVALID_TOKEN",
          message: "유효하지 않거나 만료된 ID 토큰입니다.",
        },
        { status: 401 }
      );
    }
  } catch (error: any) {
    console.error("[AUTH_SESSION_500_EXCEPTION] 예외 발생:", {
      name: error?.name,
      code: error?.code,
      message: error?.message,
      stack: error?.stack,
    });

    return NextResponse.json(
      {
        error: "INTERNAL_SERVER_ERROR",
        code: error?.code || "UNKNOWN_ERROR",
        message: "세션 처리 중 예상치 못한 서버 오류가 발생했습니다.",
      },
      { status: 500 }
    );
  }
}

/**
 * DELETE /api/auth/session
 * 로그아웃 시 httpOnly 세션 쿠키 및 cobil_auth_token 원자적 삭제
 */
export async function DELETE(request: NextRequest) {
  try {
    const response = NextResponse.json(
      { success: true, message: "세션이 성공적으로 종료되었습니다." },
      { status: 200 }
    );

    // 1. session 쿠키 삭제
    response.cookies.set({
      name: "session",
      value: "",
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      path: "/",
      sameSite: "lax",
      maxAge: 0,
    });

    // 2. cobil_auth_token 쿠키 삭제
    response.cookies.set({
      name: "cobil_auth_token",
      value: "",
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      path: "/",
      sameSite: "lax",
      maxAge: 0,
    });

    return response;
  } catch (error: any) {
    console.error("[AUTH_SESSION_DELETE_ERROR] 로그아웃 쿠키 삭제 실패:", error);
    return NextResponse.json(
      { error: "INTERNAL_SERVER_ERROR", message: "로그아웃 처리 중 오류가 발생했습니다." },
      { status: 500 }
    );
  }
}
