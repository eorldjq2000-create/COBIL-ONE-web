import { apiError } from '@/lib/apiErrorResponse';
import { NextRequest, NextResponse } from "next/server";
import { verifyFirebaseIdToken } from "@/lib/verify-firebase-token";

export async function POST(req: NextRequest) {
  try {
    const { token } = await req.json().catch(() => ({ token: null }));

    if (!token || typeof token !== "string") {
      return NextResponse.json(
        { error: "BAD_REQUEST", message: "token 필드가 필요합니다." },
        { status: 400 }
      );
    }

    const projectId = process.env.FIREBASE_PROJECT_ID || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
    if (!projectId) {
      return NextResponse.json(
        { error: "UNAUTHORIZED", message: "서버 설정 오류: FIREBASE_PROJECT_ID가 없습니다." },
        { status: 401 }
      );
    }

    try {
      await verifyFirebaseIdToken(token, projectId);
    } catch {
      return NextResponse.json(
        { error: "UNAUTHORIZED", message: "유효하지 않은 인증 토큰입니다." },
        { status: 401 }
      );
    }

    const response = NextResponse.json(
      { success: true, message: "cobil_auth_token 쿠키가 성공적으로 동기화되었습니다." },
      { status: 200 }
    );

    response.cookies.set({
      name: "cobil_auth_token",
      value: token,
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      path: "/",
      sameSite: "lax",
      maxAge: 3600, // 1시간
    });

    return response;
  } catch (error: any) {
    return apiError(error);
  }
}
