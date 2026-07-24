import { NextRequest, NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase-admin";
import { FieldValue } from "firebase-admin/firestore";
import crypto from "crypto";

// 마스킹할 민감 키워드 정규식 (서버 2차 방어)
const PII_REGEX = /(password|token|secret|auth|rrn|jumin|social|key|credential)["'\s:=]+([^"'\s,&}]+)/gi;

function sanitizeError(errorString: string): string {
  if (!errorString) return "";
  return errorString.replace(PII_REGEX, (match, p1) => `${p1}="***MASKED_SERVER***"`);
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { message, stack, source, lineno, colno, url, userAgent, userId, companyCode } = body;

    // 1. IP 및 기본 정보 추출
    const ip = req.headers.get("x-forwarded-for") || req.ip || "unknown";

    // 2. Server-side 2차 PII Sanitization
    const sanitizedMessage = sanitizeError(message || "");
    const sanitizedStack = sanitizeError(stack || "");
    const safeUrl = url || source || "unknown";

    // 3. Error Hash 생성 (에러 메시지 + 발생 URL 기반)
    const errorHash = crypto
      .createHash("sha256")
      .update(sanitizedMessage + safeUrl)
      .digest("hex");

    const db = getAdminDb();
    const errorLogsRef = db.collection("SystemLogs");

    // 4. Firestore 쿼리 (최근 24시간 내 동일 에러 찾기)
    const twentyFourHoursAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const existingSnapshot = await errorLogsRef
      .where("errorHash", "==", errorHash)
      .where("lastSeenAt", ">", twentyFourHoursAgo)
      .limit(1)
      .get();

    const now = new Date();
    // 30일 후 파기(TTL)
    const ttlDate = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);

    if (!existingSnapshot.empty) {
      // 5-1. 동일 에러 존재 시 count 갱신 (Error Grouping)
      const doc = existingSnapshot.docs[0];
      await doc.ref.update({
        count: FieldValue.increment(1),
        lastSeenAt: now,
        recentIp: ip,
        recentUserAgent: userAgent,
        recentUserId: userId,
      });
    } else {
      // 5-2. 신규 에러 기록 생성
      await errorLogsRef.add({
        type: "client_error",
        errorHash,
        message: sanitizedMessage,
        stack: sanitizedStack,
        url: safeUrl,
        lineno,
        colno,
        userAgent,
        ip,
        userId,
        companyCode,
        count: 1,
        createdAt: now,
        lastSeenAt: now,
        expiredAt: ttlDate, // 30일 자동 파기 TTL용 필드
      });
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Error logging failed:", error);
    return NextResponse.json(
      { success: false, error: "Internal Server Error" },
      { status: 500 }
    );
  }
}
