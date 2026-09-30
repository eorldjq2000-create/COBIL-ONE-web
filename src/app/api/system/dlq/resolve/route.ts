import { apiError } from '@/lib/apiErrorResponse';
import { NextRequest, NextResponse } from "next/server";
import { verifyUser } from '@/lib/api-auth';
import { adminDb } from "@/lib/firebaseAdmin";
import { FieldValue } from "firebase-admin/firestore";

const SAFE_ID_RE = /^[A-Za-z0-9_-]{1,128}$/;

// 실패 대기열(DLQ) 해결 = "해결 표시"만. 예전의 강제 덮어쓰기(본문이 정한 컬렉션·문서에 merge 쓰기)는
// 같은 회사 아무 직원이 급여·결제 문서까지 덮어쓸 수 있어 폐기했다(FINAL_PLAN D6=A).
function parseBody(body: unknown): string | null {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const keys = Object.keys(body);
  if (keys.length !== 1 || keys[0] !== "dlqItemId") return null;
  const id = (body as { dlqItemId: unknown }).dlqItemId;
  if (typeof id !== "string" || !SAFE_ID_RE.test(id)) return null;
  return id;
}

export async function POST(req: NextRequest) {
  try {
    const auth = await verifyUser(req);
    if (auth.error || !auth.uid || !auth.userData) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: auth.status || 401 });
    }
    const { company_code, role, rank } = auth.userData;
    if (!company_code || !(role === "master" || rank === "대표")) {
      return NextResponse.json({ error: "대표만 처리할 수 있습니다." }, { status: 403 });
    }

    const dlqItemId = parseBody(await req.json().catch(() => null));
    if (!dlqItemId) return NextResponse.json({ error: "잘못된 요청입니다." }, { status: 400 });

    const idempotencyKey = req.headers.get("Idempotency-Key");
    if (!idempotencyKey || !SAFE_ID_RE.test(idempotencyKey)) {
      return NextResponse.json({ error: "Idempotency-Key 헤더가 필요합니다." }, { status: 400 });
    }

    const dlqRef: FirebaseFirestore.DocumentReference = adminDb.collection("System_DLQ").doc(dlqItemId);
    const lockRef: FirebaseFirestore.DocumentReference = adminDb.collection("IdempotencyKeys").doc(idempotencyKey);

    const outcome = await adminDb.runTransaction(async (tx: FirebaseFirestore.Transaction) => {
      const [lockSnap, dlqSnap] = await Promise.all([tx.get(lockRef), tx.get(dlqRef)]);
      if (lockSnap.exists) return "duplicate" as const;
      // 다른 회사 문서의 존재 여부를 알리지 않으려고 없음·타사 모두 404
      if (!dlqSnap.exists || dlqSnap.data()?.company_code !== company_code) return "not_found" as const;
      if (dlqSnap.data()?.resolved === true) return "duplicate" as const;
      tx.update(dlqRef, { resolved: true, resolved_at: FieldValue.serverTimestamp(), resolved_by: auth.uid });
      tx.create(lockRef, { created_at: FieldValue.serverTimestamp(), action: "system_dlq_resolve", uid: auth.uid });
      return "resolved" as const;
    });

    if (outcome === "not_found") return NextResponse.json({ error: "항목을 찾을 수 없습니다." }, { status: 404 });
    if (outcome === "duplicate") return NextResponse.json({ ok: true, duplicate: true }, { status: 200 });
    return NextResponse.json({ ok: true }, { status: 200 });
  } catch (error: unknown) {
    return apiError(error);
  }
}
