import { NextRequest, NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase-admin";
import { FieldValue } from "firebase-admin/firestore";
import crypto from "crypto";
import { verifyUser } from "@/lib/api-auth";
import { checkRateLimit } from "@/lib/rateLimit";

const PII_REGEX = /(password|token|secret|auth|rrn|jumin|social|key|credential)["'\s:=]+([^"'\s,&}]+)/gi;

function sanitizeError(errorString: string): string {
  if (!errorString) return "";
  return errorString.replace(PII_REGEX, (match, p1) => `${p1}="***MASKED_SERVER***"`);
}

export async function POST(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.error || !authResult.userData) {
      return NextResponse.json(
        { error: authResult.error || "Unauthorized" },
        { status: authResult.status || 401 }
      );
    }

    const rateLimit = await checkRateLimit(`errlog_${authResult.uid}`, 100, 3600);
    if (!rateLimit.success) {
      return NextResponse.json(
        { error: "요청이 너무 많습니다. 잠시 후 다시 시도해주세요." },
        { status: 429 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const message = String(body?.message || "Unknown error").slice(0, 4000);
    const stack = String(body?.stack || "").slice(0, 4000);
    const source = body?.source || "";
    const lineno = body?.lineno;
    const colno = body?.colno;
    const url = body?.url || source;
    const userAgent = body?.userAgent || "";

    // 사용자·회사는 토큰에서만 — 본문 값은 위조 가능하므로 무시
    const user_id = authResult.uid;
    const company_code = authResult.userData.company_code || "anonymous";

    const ip = req.headers.get("x-forwarded-for") || "unknown";

    const sanitizedMessage = sanitizeError(message);
    const sanitizedStack = sanitizeError(stack);
    const safeUrl = url || source || "unknown";

    const errorHash = crypto
      .createHash("sha256")
      .update(sanitizedMessage + safeUrl)
      .digest("hex");

    try {
      const db = getAdminDb();
      const errorLogsRef = db.collection("SystemLogs");

      const now = new Date();
      const kstOffset = 9 * 60 * 60 * 1000;
      const kstDate = new Date(now.getTime() + kstOffset);
      const dateString = kstDate.toISOString().split("T")[0];
      
      const docId = `${errorHash}_${dateString}`;
      const docRef = errorLogsRef.doc(docId);
      const ttlDate = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);

      const docSnap = await docRef.get().catch(() => null);

      if (docSnap && docSnap.exists) {
        await docRef.update({
          count: FieldValue.increment(1),
          last_seen_at: now,
          recent_ip: ip,
          recent_user_agent: userAgent,
          recent_user_id: user_id,
        }).catch(() => {});
      } else {
        await docRef.set({
          type: "client_error",
          error_hash: errorHash,
          message: sanitizedMessage,
          stack: sanitizedStack,
          url: safeUrl,
          lineno: lineno ?? null,
          colno: colno ?? null,
          user_agent: userAgent ?? null,
          ip: ip ?? null,
          user_id: user_id ?? null,
          company_code: company_code ?? null,
          count: 1,
          created_at: now,
          last_seen_at: now,
          expired_at: ttlDate,
        }).catch(() => {});
      }
    } catch (dbErr) {
      console.warn("[ERROR_LOGS_WARN] SystemLogs DB write fallback:", dbErr);
    }

    return NextResponse.json({ success: true }, { status: 200 });
  } catch (error: any) {
    console.error("[ERROR_LOGS_EXCEPTION] Safe fallback:", error);
    return NextResponse.json({ success: true, warning: "Handled with fallback" }, { status: 200 });
  }
}
