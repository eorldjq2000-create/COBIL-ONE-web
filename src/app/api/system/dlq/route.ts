import { NextRequest, NextResponse } from "next/server";
import { verifyUser } from "@/lib/api-auth";
import { getAdminDb } from "@/lib/firebase-admin";
import { FieldValue } from "firebase-admin/firestore";
import { z } from "zod";

const MAX_PAYLOAD_BYTES = 50 * 1024; // 50KB

const DlqSchema = z
  .object({
    original_collection: z.string().min(1).max(100),
    payload_data: z.record(z.string(), z.any()),
    error_message: z.string().min(1).max(2000),
    company_code: z.string().optional(),
  })
  .strict();

export async function POST(req: NextRequest) {
  const authResult = await verifyUser(req);
  if (authResult.error || !authResult.userData || !authResult.uid) {
    return NextResponse.json(
      { error: authResult.error || "Unauthorized" },
      { status: authResult.status || 401 }
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parseResult = DlqSchema.safeParse(body);
  if (!parseResult.success) {
    return NextResponse.json(
      { error: "Invalid request payload", details: parseResult.error.issues },
      { status: 400 }
    );
  }

  const { original_collection, payload_data, error_message } = parseResult.data;

  // JSON 크기 50KB 이하 검증
  const jsonBytes = Buffer.byteLength(JSON.stringify(payload_data), "utf8");
  if (jsonBytes > MAX_PAYLOAD_BYTES) {
    return NextResponse.json(
      { error: "payload_data exceeds 50KB limit" },
      { status: 400 }
    );
  }

  const uid = authResult.uid;
  const tokenCompanyCode = authResult.userData.company_code || null;

  const adminDb = getAdminDb();
  const batch = adminDb.batch();

  // 1. System_DLQ 저장 (company_code는 토큰에서 추출된 값 강제)
  const dlqRef = adminDb.collection("System_DLQ").doc();
  batch.set(dlqRef, {
    original_collection,
    payload_data,
    error_message,
    user_uid: uid,
    company_code: tokenCompanyCode,
    attempted_at: FieldValue.serverTimestamp(),
    created_at: FieldValue.serverTimestamp(), resolved: false, error_reason: error_message,
  });

  // 2. Users/{uid}/Notifications 알림 저장 (동일 배치)
  const notifRef = adminDb.collection("Users").doc(uid).collection("Notifications").doc();
  batch.set(notifRef, {
    type: "dlq_alert",
    title: "오프라인 전표 등록 실패",
    message: `권한 문제 또는 에러로 기안이 취소되었습니다. (${error_message})`,
    payload_data,
    collectionName: original_collection,
    status: "unread",
    created_at: FieldValue.serverTimestamp(),
    auto_restore_available: true,
  });

  await batch.commit();

  return NextResponse.json({ success: true, id: dlqRef.id });
}
