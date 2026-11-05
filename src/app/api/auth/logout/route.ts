import { apiError } from '@/lib/apiErrorResponse';
import { NextRequest, NextResponse } from "next/server";
import { authService } from "@/services/auth.service";
import { isAllowedOrigin } from "@/lib/security/originGuard";

export async function POST(request: NextRequest) {
  try {
    const origin = request.headers.get("origin") || request.headers.get("referer");
    const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";
    
    // CSRF Protection
    if (!isAllowedOrigin(origin, siteUrl)) {
      return NextResponse.json({ error: "CSRF Token missing or invalid origin" }, { status: 403 });
    }

    const sessionCookie = request.cookies.get("session")?.value;
    if (sessionCookie) {
      try {
        const decodedClaims = await authService.verifySessionCookie(sessionCookie);
        const isImp = Boolean(
          decodedClaims?.imp === true ||
          decodedClaims?.uid?.startsWith('imp_') ||
          decodedClaims?.target_uid
        );
        if (!isImp) {
          await authService.revokeUserSessions(decodedClaims.uid);
        }
      } catch (e) {
        // Ignore verification errors during logout (e.g. token already expired)
        console.warn('Session verification failed during logout, proceeding with cookie deletion');
      }
    }

    const response = NextResponse.json({ success: true }, { status: 200 });
    response.cookies.delete("session");

    return response;
  } catch (error: any) {
    return apiError(error);
  }
}
