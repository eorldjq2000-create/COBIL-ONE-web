"use client";

import React, { useState, useRef, useEffect } from 'react';
import { Play } from 'lucide-react';
import { toast } from 'sonner';
import { doc, getDoc, collection, query, where, limit, getDocs } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { useAuth } from '@/contexts/AuthContext';
import { hasPermission } from '@/utils/permissions';
import { useApiClient } from '@/lib/apiClient';
import { useLanguage } from '@/contexts/LanguageContext';
import {
  bomMaterialsToItems,
  buildProductionOrderPayload,
} from './mrpToProductionOrder.logic';

export interface MrpCreateProductionOrderButtonProps {
  bomId: string;
  quantity: number;
  dueDate: string;
  runId: string | null;
}

export default function MrpCreateProductionOrderButton({
  bomId,
  quantity,
  dueDate,
  runId,
}: MrpCreateProductionOrderButtonProps) {
  const { appUser } = useAuth();
  const apiFetch = useApiClient();
  const { t } = useLanguage();

  const [loading, setLoading] = useState(false);
  const [created, setCreated] = useState(false);

  const idempotencyMapRef = useRef<{ runId: string; key: string } | null>(null);
  const lastRunIdRef = useRef<string | null>(runId);

  useEffect(() => {
    if (lastRunIdRef.current !== runId) {
      lastRunIdRef.current = runId;
      setCreated(false);
    }
  }, [runId]);

  if (!hasPermission(appUser, 'canWriteProduction') || !runId) {
    return null;
  }

  if (!idempotencyMapRef.current || idempotencyMapRef.current.runId !== runId) {
    idempotencyMapRef.current = {
      runId,
      key: crypto.randomUUID(),
    };
  }
  const idempotencyKey = idempotencyMapRef.current.key;

  const handleCreateOrder = async () => {
    const company_code = appUser?.company_code;
    if (!company_code) {
      toast.error('회사 정보를 찾을 수 없습니다.');
      return;
    }
    const trimmedBomId = (bomId || '').trim();
    if (!trimmedBomId) {
      toast.error(t('BOM을 선택하세요') || 'BOM을 선택하세요');
      return;
    }

    setLoading(true);
    try {
      let bomData: Record<string, any> | null = null;
      let foundBomId = trimmedBomId;

      const bomDocRef = doc(db, 'Companies', company_code, 'BOM', trimmedBomId);
      const bomSnap = await getDoc(bomDocRef);

      if (bomSnap.exists()) {
        bomData = bomSnap.data() as Record<string, any>;
        foundBomId = bomSnap.id;
      } else {
        const bomCol = collection(db, 'Companies', company_code, 'BOM');
        const q1 = query(bomCol, where('product_id', '==', trimmedBomId), limit(1));
        const snap1 = await getDocs(q1);
        if (!snap1.empty) {
          bomData = snap1.docs[0].data() as Record<string, any>;
          foundBomId = snap1.docs[0].id;
        } else {
          const q2 = query(bomCol, where('product_code', '==', trimmedBomId), limit(1));
          const snap2 = await getDocs(q2);
          if (!snap2.empty) {
            bomData = snap2.docs[0].data() as Record<string, any>;
            foundBomId = snap2.docs[0].id;
          }
        }
      }

      if (!bomData) {
        toast.error('BOM 정보를 찾을 수 없습니다.');
        return;
      }

      const rawMaterials = Array.isArray(bomData.materials) ? bomData.materials : [];
      const { items, invalid } = bomMaterialsToItems(rawMaterials);
      if (invalid.length > 0) {
        toast.error(`${invalid.join(', ')}: 소수 소요량은 생산지시 화면에서 직접 입력`);
        return;
      }

      const branchId = appUser?.branch || 'HQ';
      const confirmMsg = t('mrp.createProductionOrderConfirm') || 'MRP 결과대로 생산지시를 만듭니다. 진행할까요?';
      if (!window.confirm(confirmMsg)) {
        return;
      }

      const productName = String(bomData.product_name || bomData.name || 'Unknown');
      const payload = buildProductionOrderPayload({
        idempotencyKey,
        bomId: foundBomId,
        productName,
        branchId,
        quantity,
        dueDate,
        items,
      });

      const response = await apiFetch('/api/trade/production-orders', {
        method: 'POST',
        body: JSON.stringify(payload),
      });

      if (response.status === 409) {
        toast.info(t('mrp.alreadyCreated') || '이미 생성된 생산지시입니다');
        return;
      }

      if (!response.ok) {
        let errData;
        try {
          errData = await response.json();
        } catch {
          throw new Error(t('서버 응답을 해석할 수 없습니다. 다시 시도하세요.'));
        }
        throw new Error(errData?.error || '생산지시 생성 실패');
      }

      toast.success('생산지시가 성공적으로 등록되었습니다.');
      setCreated(true);
    } catch (err: any) {
      console.error(err);
      toast.error(err?.message || '생산지시 등록 중 오류가 발생했습니다.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <button
      type="button"
      onClick={handleCreateOrder}
      disabled={loading || created}
      className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs rounded-xl shadow-md flex items-center gap-2 transition-all disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed"
    >
      <Play className="w-4 h-4" />
      <span>{t('mrp.createProductionOrder') || '생산지시 생성'}</span>
    </button>
  );
}
