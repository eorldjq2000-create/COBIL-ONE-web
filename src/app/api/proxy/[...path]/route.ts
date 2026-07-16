import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";

const BACKEND_INTERNAL_API_URL = process.env.BACKEND_API_URL || "https://api.cobilone.internal";

export async function POST(req: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  try {
    const { path } = await context.params;
    const pathString = path.join("/");
    const targetUrl = `${BACKEND_INTERNAL_API_URL}/api/${pathString}`;

    // 1. HTTP-Only 쿠키에서 인증 토큰을 추출하여 보안성 확보 (sameSite: strict, secure: true, httpOnly: true 정책 연계)
    const cookieStore = await cookies();
    const token = cookieStore.get("cobil_auth_token")?.value;

    if (!token) {
      return NextResponse.json({ error: "BFF Auth Guard: Unauthorized Access Attempt." }, { status: 401 });
    }

    const payload = await req.json();

    // 2. 백엔드 내부 보안 서브시스템으로 인증 정보를 헤더에 바인딩하여 요청 프록싱
    const backendResponse = await fetch(targetUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    });

    if (backendResponse.status === 401) {
      return NextResponse.json({ error: "Session Expired. Please Re-authenticate." }, { status: 401 });
    }

    const data = await backendResponse.json();
    return NextResponse.json(data, { status: backendResponse.status });
  } catch (error) {
    const err = error as Error;
    return NextResponse.json({ error: "BFF Proxy Gate Exception: " + err.message }, { status: 500 });
  }
}
