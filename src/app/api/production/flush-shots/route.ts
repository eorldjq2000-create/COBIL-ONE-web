import { apiError } from '@/lib/apiErrorResponse';
import { NextRequest, NextResponse } from 'next/server'
import { getAdminDb } from '@/lib/firebase-admin'
import { FieldValue } from 'firebase-admin/firestore'
import { logShotCount } from '@/lib/db/productionOfflineDb'
import { verifyUser } from '@/lib/api-auth'

export async function POST(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.error || !authResult.userData) {
      return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status || 401 });
    }
    const userCompanyCode = authResult.userData.company_code;

    const adminDb = getAdminDb()
    const { company_code: bodyCompanyCode, shots } = await req.json()
    const targetCompanyCode = bodyCompanyCode || userCompanyCode;

    if (userCompanyCode !== targetCompanyCode) {
      return NextResponse.json({ error: '🚨 [보안 거부] 타사 설비 데이터 조작 권한이 없습니다.' }, { status: 403 });
    }

    if (!targetCompanyCode || !shots) {
      return NextResponse.json({ error: "Missing parameters" }, { status: 400 })
    }

    const batch = adminDb.batch()

    for (const [eqId, count] of Object.entries(shots)) {
      const numCount = Number(count)
      if (numCount <= 0) continue

      // 1. Firestore increment() 벌크 업데이트
      const eqRef = adminDb.collection("Companies").doc(targetCompanyCode).collection("Equipments").doc(eqId)
      batch.update(eqRef, {
        current_shots: FieldValue.increment(numCount),
        last_flushed_at: FieldValue.serverTimestamp()
      })

      // 2. SQLite 로컬 단일 큐 엔진 동시 적재 (정전 대비 무결성 로그)
      try {
        logShotCount(eqId, numCount)
      } catch(sqliteErr) {
        console.warn("SQLite Edge Logging failed for eqId:", eqId, sqliteErr)
      }
    }

    await batch.commit()
    return NextResponse.json({ success: true, message: "Shots flushed and logged to Edge DB securely" }, { status: 200 })

  } catch (err: any) {
    return apiError(err);
  }
}
