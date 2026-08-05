import { useState } from 'react';
import { db } from '@/lib/firebase';
import { doc, runTransaction, serverTimestamp, collection } from 'firebase/firestore';

export function useStockInOutTransaction() {
  const [submitting, setSubmitting] = useState(false);

  const executeStockTransaction = async (companyCode: string, userName: string, materialCode: string, qty: number, type: 'IN' | 'OUT') => {
    setSubmitting(true);
    try {
      await runTransaction(db, async (transaction) => {
        const itemRef = doc(db, "Companies", companyCode, "Inventory", materialCode);
        const itemSnap = await transaction.get(itemRef);

        const currentQty = itemSnap.exists() ? (itemSnap.data().quantity || 0) : 0;
        if (type === 'OUT' && currentQty < qty) {
          throw new Error(`[음수 재고 방지 차단] 현재 재고(${currentQty}개)보다 출고 요청 수량(${qty}개)이 큽니다.`);
        }

        const newQty = type === 'IN' ? currentQty + qty : currentQty - qty;
        transaction.set(itemRef, { material_code: materialCode, quantity: newQty, updatedAt: serverTimestamp() }, { merge: true });

        // StockLogs Audit Trail
        const logRef = doc(collection(db, "Companies", companyCode, "StockLogs"));
        transaction.set(logRef, {
          material_code: materialCode, changeQty: type === 'IN' ? qty : -qty, finalQty: newQty, updatedBy: userName, created_at: serverTimestamp()
        });
      });
    } finally {
      setSubmitting(false);
    }
  };

  return { submitting, executeStockTransaction };
}
