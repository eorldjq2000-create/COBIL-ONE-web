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
    const ip = req.headers.get("x-forwarded-for") || "unknown";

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

    // 4. No-index Architecture: Create a document ID based on hash + KST Date
    const now = new Date();
    // KST 시간 기준 Date 객체 생성
    const kstOffset = 9 * 60 * 60 * 1000;
    const kstDate = new Date(now.getTime() + kstOffset);
    const dateString = kstDate.toISOString().split("T")[0]; // YYYY-MM-DD in KST
    
    const docId = `${errorHash}_${dateString}`;
    const docRef = errorLogsRef.doc(docId);
    
    // 30일 후 파기(TTL)
    const ttlDate = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);

    const docSnap = await docRef.get();

    if (docSnap.exists) {
      // 5-1. 동일 에러 존재 시 count 갱신 (Error Grouping)
      await docRef.update({
        count: FieldValue.increment(1),
        lastSeenAt: now,
        recentIp: ip,
        recentUserAgent: userAgent,
        recentUserId: userId,
      });
    } else {
      // 5-2. 신규 에러 기록 생성
      await docRef.set({
        type: "client_error",
        errorHash,
        message: sanitizedMessage,
        stack: sanitizedStack,
        url: safeUrl,
        lineno: lineno ?? null,
        colno: colno ?? null,
        userAgent: userAgent ?? null,
        ip: ip ?? null,
        userId: userId ?? null,
        companyCode: companyCode ?? null,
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
