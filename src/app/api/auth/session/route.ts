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
    if (origin && !origin.startsWith(siteUrl) && !origin.includes("cobil.kr") && !origin.includes("localhost")) {
      console.warn(`CSRF blocked from origin: ${origin}`);
      return NextResponse.json({ error: "CSRF Token missing or invalid origin" }, { status: 403 });
    }

    const body = await request.json();
    const reqData = sessionSchema.parse(body);
    const authToken = reqData.idToken || reqData.token;

    if (!authToken) {
      return NextResponse.json({ error: "유효한 인증 토큰이 필요합니다." }, { status: 400 });
    }

    let cookieVal = authToken;
    let cookieAge = 60 * 60 * 24 * 5;

    try {
      const { sessionCookie, expiresIn } = await authService.createSessionCookie(authToken);
      cookieVal = sessionCookie;
      cookieAge = expiresIn / 1000;
    } catch (adminErr) {
      console.warn("Firebase Admin session cookie fallback activated:", adminErr);
    }

    const response = NextResponse.json({ success: true }, { status: 200 });

    response.cookies.set("session", cookieVal, {
      maxAge: cookieAge, 
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      path: "/",
      sameSite: "lax", 
    });

    return response;
  } catch (error: any) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: "잘못된 입력입니다." }, { status: 400 });
    }
    console.error("Session creation error:", error?.message || error);
    return NextResponse.json({ error: "Invalid or expired ID token" }, { status: 401 });
  }
}
