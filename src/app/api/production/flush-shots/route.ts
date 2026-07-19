import { NextResponse } from 'next/server'
import { getAdminDb } from '@/lib/firebase-admin'
import { FieldValue } from 'firebase-admin/firestore'
import { logShotCount } from '@/lib/db/productionOfflineDb'

export async function POST(req: Request) {
  try {
    const adminDb = getAdminDb()
    const { companyCode, shots } = await req.json()
    if (!companyCode || !shots) {
      return NextResponse.json({ error: "Missing parameters" }, { status: 400 })
    }

    const batch = adminDb.batch()

    for (const [eqId, count] of Object.entries(shots)) {
      const numCount = Number(count)
      if (numCount <= 0) continue

      // 1. Firestore increment() 벌크 업데이트
      const eqRef = adminDb.collection("Companies").doc(companyCode).collection("Equipments").doc(eqId)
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
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
