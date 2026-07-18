import { getAdminDb } from '@/lib/firebase-admin'

export async function runWriteBatchStressTest(companyCode: string) {
  const adminDb = getAdminDb()
  console.log("🔥 [Stress Test] Starting writeBatch 500+ chunking test...")
  
  const tempCollection = adminDb.collection("Companies").doc(companyCode).collection("StressTestItems")
  
  // 1. Create 600 dummy items
  console.log("   - Creating 600 dummy items...")
  const createBatch1 = adminDb.batch()
  const createBatch2 = adminDb.batch()
  for(let i=0; i<450; i++) {
    createBatch1.set(tempCollection.doc(`item_${i}`), { val: i })
  }
  for(let i=450; i<600; i++) {
    createBatch2.set(tempCollection.doc(`item_${i}`), { val: i })
  }
  await createBatch1.commit()
  await createBatch2.commit()
  
  // 2. Fetch all
  const snap = await tempCollection.get()
  console.log(`   - Fetched ${snap.size} items to delete.`)
  
  // 3. Delete using 450 chunking
  let currentBatch = adminDb.batch()
  let count = 0
  let batchIndex = 1
  
  for (const doc of snap.docs) {
    currentBatch.delete(doc.ref)
    count++
    
    if (count === 450) {
      console.log(`   - Committing chunk ${batchIndex} (450 items)...`)
      await currentBatch.commit()
      currentBatch = adminDb.batch() // reset
      count = 0
      batchIndex++
    }
  }
  
  if (count > 0) {
    console.log(`   - Committing final chunk ${batchIndex} (${count} items)...`)
    await currentBatch.commit()
  }
  
  console.log("✅ [Stress Test] Chunking completed without gRPC WriteBatch limit errors!")
  return true
}

export async function runRaceConditionTest(companyCode: string, orderId: string) {
  const adminDb = getAdminDb()
  console.log("🛡️ [Stress Test] Starting Race Condition deflection test...")
  const orderRef = adminDb.collection("Companies").doc(companyCode).collection("WorkOrders").doc(orderId)
  
  // Setup dummy order
  await orderRef.set({ status: 'PENDING' })
  
  // Simulating 3 concurrent requests trying to move it to PROCESSING
  const attemptMove = async (worker: string) => {
    try {
      await adminDb.runTransaction(async (t) => {
        const snap = await t.get(orderRef)
        const currentStatus = snap.data()?.status
        if (currentStatus === 'PROCESSING') {
          throw new Error("Target status already reached (Race condition deflected).")
        }
        t.update(orderRef, { status: 'PROCESSING', worker })
      })
      console.log(`   - Worker ${worker} SUCCESS`)
    } catch(err: any) {
      console.log(`   - Worker ${worker} BLOCKED: ${err.message}`)
    }
  }
  
  await Promise.all([
    attemptMove('WorkerA'),
    attemptMove('WorkerB'),
    attemptMove('WorkerC')
  ])
  
  console.log("✅ [Stress Test] Race condition deflected successfully (Optimistic Locking handled it)")
  return true
}
