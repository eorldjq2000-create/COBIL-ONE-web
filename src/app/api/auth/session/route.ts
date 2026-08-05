import { NextRequest, NextResponse } from "next/server";
import { authService } from "@/services/auth.service";
import { z } from "zod";

const sessionSchema = z.object({
  idToken: z.string().optional(),
  token: z.string().optional(),
}).refine(data => data.idToken || data.token, {
  message: "idToken 또는 token 필드가 필요합니다.",
});

export async function POST(request: NextRequest) {
  try {
    const origin = request.headers.get("origin") || request.headers.get("referer");
    const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";
    
    // CSRF Protection
    const host = request.headers.get("host");
    if (origin && host) {
      try {
        const originHost = new URL(origin).host;
        const isSameHost = originHost === host;
        const isAllowedDomain = origin.includes("cobil.kr") || origin.includes("localhost") || origin.includes("vercel.app");
        if (!isSameHost && !isAllowedDomain && !origin.startsWith(siteUrl)) {
          console.warn(`CSRF blocked from origin: ${origin}, host: ${host}`);
          return NextResponse.json({ error: "CSRF Token missing or invalid origin" }, { status: 403 });
        }
      } catch (e) {
        // URL parsing fallback
      }
    }

    const body = await request.json().catch(() => null);
    if (!body) {
      console.error("[AUTH_SESSION_ERROR] 요청 바디 데이터 파싱 실패");
      return NextResponse.json({ error: "BAD_REQUEST", message: "유효한 JSON 요청이 필요합니다." }, { status: 400 });
    }

    const parseResult = sessionSchema.safeParse(body);
    if (!parseResult.success) {
      console.error("[AUTH_SESSION_ERROR] Zod 파싱 실패:", parseResult.error.format());
      return NextResponse.json({ error: "BAD_REQUEST", message: "idToken 또는 token 필드가 필요합니다." }, { status: 400 });
    }

    const authToken = parseResult.data.idToken || parseResult.data.token;

    // 서버 측 Firebase Admin 환경 변수 유효성 사전 점검
    const privateKey = process.env.FIREBASE_PRIVATE_KEY;
    const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
    const projectId = process.env.FIREBASE_PROJECT_ID || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;

    if (!privateKey || !clientEmail || !projectId) {
      console.error("[AUTH_SESSION_CONFIG_ERROR] Firebase Admin 환경 변수가 누락되었습니다.", {
        hasPrivateKey: !!privateKey,
        hasClientEmail: !!clientEmail,
        hasProjectId: !!projectId,
      });
      return NextResponse.json(
        {
          error: "CONFIG_ERROR",
          message: "서버 환경 변수(Firebase Admin Key)가 설정되지 않았습니다.",
        },
        { status: 500 }
      );
    }

    const { sessionCookie, expiresIn } = await authService.createSessionCookie(authToken!);

    const response = NextResponse.json({ success: true, message: "세션이 성공적으로 생성되었습니다." }, { status: 200 });

    response.cookies.set("session", sessionCookie, {
      maxAge: expiresIn / 1000,
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      path: "/",
      sameSite: "lax",
    });

    return response;
  } catch (error: any) {
    console.error("[AUTH_SESSION_500_EXCEPTION] 세션 쿠키 생성 중 예외 발생:", {
      name: error?.name,
      code: error?.code,
      message: error?.message,
      stack: error?.stack,
    });

    return NextResponse.json(
      {
        error: "INTERNAL_SERVER_ERROR",
        message: "세션 처리 중 서버 에러가 발생했습니다.",
        code: error?.code || "UNKNOWN_ERROR",
        details: error?.message || String(error),
      },
      { status: 500 }
    );
  }
}

