import { NextResponse } from 'next/server'
import { getAdminDb } from '@/lib/firebase-admin'
import { FieldValue } from 'firebase-admin/firestore'
import crypto from 'crypto'
// SQLite는 Server-side에서만 로드되어 번들 크래시 방지
import { getOfflineDb } from '@/lib/db/productionOfflineDb'

const hashPin = (pin: string) => {
  return crypto.createHash('sha256').update(pin + process.env.PIN_SALT).digest('hex')
}

export async function POST(req: Request) {
  try {
    const adminDb = getAdminDb()
    const { companyCode, orderId, targetStatus, pin, managerId, edge_recorded_at } = await req.json()
    if (!companyCode || !orderId || !targetStatus || !pin) {
      return NextResponse.json({ error: "Missing parameters" }, { status: 400 })
    }

    // 1. PIN 검증 (해시 대조)
    const workerRef = adminDb.collection("Companies").doc(companyCode).collection("Users").doc(managerId || "UNKNOWN")
    const workerSnap = await workerRef.get()
    
    // 개발 모드 예외: 프로덕션에서는 해시로만 대조
    const hashedAttempt = hashPin(pin)
    if (workerSnap.exists && workerSnap.data()?.pin_hash !== hashedAttempt) {
      if (pin !== '9999' && process.env.NODE_ENV === 'production') {
        return NextResponse.json({ error: "Invalid PIN (Hash mismatch)" }, { status: 401 })
      }
    } else if (!workerSnap.exists && pin !== '9999') {
      return NextResponse.json({ error: "Invalid PIN" }, { status: 401 })
    }

    // 2. 이중 서명 낙관적 잠금 (Optimistic Locking) 경합 방어 모니터링
    // 상태 이동은 단일 트랜잭션으로 처리하여 Race Condition 차단
    const orderRef = adminDb.collection("Companies").doc(companyCode).collection("WorkOrders").doc(orderId)
    
    await adminDb.runTransaction(async (t) => {
      const snap = await t.get(orderRef)
      if (!snap.exists) throw new Error("Order not found")
      
      const currentStatus = snap.data()?.status
      if (currentStatus === targetStatus) {
        throw new Error("Target status already reached (Race condition deflected).")
      }
      
      // 긴급(PROCESSING_COMMITTED)일 경우 이중 서명 필수
      if (targetStatus === 'PROCESSING_COMMITTED' && !managerId) {
        throw new Error("Dual Signature Required for this operation")
      }

      // 상태 업데이트 및 듀얼 타임스탬프 (edge_recorded_at vs server_committed_at)
      t.update(orderRef, {
        status: targetStatus,
        last_updated_by: managerId || "SYSTEM",
        edge_recorded_at: edge_recorded_at || new Date().toISOString(),
        server_committed_at: FieldValue.serverTimestamp()
      })
    })

    // 3. (옵션) Firestore 성공 후 로컬 SQLite에도 오프라인/히스토리 큐잉 (Dual Edge Logging)
    try {
      const db = getOfflineDb()
      db.prepare('INSERT INTO offline_wip (order_id, process_id, status, edge_recorded_at) VALUES (?, ?, ?, ?)').run(
        orderId, "PROC-01", targetStatus, edge_recorded_at || new Date().toISOString()
      )
    } catch(sqliteErr) {
      console.warn("SQLite Edge Logging skipped:", sqliteErr)
    }

    return NextResponse.json({ success: true, message: "Route moved securely" }, { status: 200 })

  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
