/**
 * OCR Coin Token Refund Service (Atomic Idempotent Operation)
 */

import { getAdminDb } from '@/lib/firebase-admin';
import { FieldValue } from 'firebase-admin/firestore';

export async function refundOcrCoin(companyCode: string, requestId: string, tokensToRefund = 1): Promise<void> {
  const adminDb = getAdminDb();
  
  try {
    await adminDb.runTransaction(async (transaction) => {
      const refundRef = adminDb.collection('Companies').doc(companyCode).collection('RefundLogs').doc(requestId);
      const refundDoc = await transaction.get(refundRef);
      
      // Idempotency Check: if already refunded, do nothing
      if (refundDoc.exists) {
        console.log(`[OCR Refund] RequestId ${requestId} already refunded for ${companyCode}. Skipping.`);
        return;
      }
      
      const companyRef = adminDb.collection('Companies').doc(companyCode);
      
      // 1. Mark as refunded
      transaction.set(refundRef, {
        refundedAt: FieldValue.serverTimestamp(),
        tokens: tokensToRefund,
        reason: 'OCR_PARSING_FAILED'
      });
      
      // 2. Increment user token balance
      transaction.update(companyRef, {
        aiOcrCoins: FieldValue.increment(tokensToRefund)
      });
    });
    
    console.log(`[OCR Refund] Successfully refunded ${tokensToRefund} coin(s) for ${companyCode} (Req: ${requestId})`);
  } catch (err) {
    console.error(`[OCR Refund] Failed to refund coins for ${companyCode} (Req: ${requestId})`, err);
  }
}
