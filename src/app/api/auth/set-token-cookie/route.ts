import { apiError } from '@/lib/apiErrorResponse';
import { NextRequest, NextResponse } from "next/server";

export async function POST(req: NextRequest) {
  try {
    const { token } = await req.json().catch(() => ({ token: null }));

    if (!token || typeof token !== "string") {
      return NextResponse.json(
        { error: "BAD_REQUEST", message: "token 필드가 필요합니다." },
        { status: 400 }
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
