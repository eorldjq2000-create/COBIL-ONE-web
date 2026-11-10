"use client";

import React, { useState, useRef, useEffect } from 'react';
import { Play } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/AuthContext';
import { hasPermission } from '@/utils/permissions';
import { v2Fetch } from '@/lib/v2/client';
import { useLanguage } from '@/contexts/LanguageContext';

export interface MrpCreateProductionOrderButtonProps {
  bomId: string;
  quantity: number;
  dueDate: string;
  runId: string | null;
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default function MrpCreateProductionOrderButton({
  bomId,
  quantity,
  dueDate,
  runId,
}: MrpCreateProductionOrderButtonProps) {
  const { appUser } = useAuth();
  const { t } = useLanguage();
  const companyId = appUser?.company_code || 'COMP_A';
  const branchId = appUser?.branch || null;

  const [loading, setLoading] = useState(false);
  const [created, setCreated] = useState(false);
  const lastRunIdRef = useRef<string | null>(runId);
  const idempotencyRef = useRef<{ runId: string; key: string } | null>(null);

  useEffect(() => {
    if (lastRunIdRef.current !== runId) {
      lastRunIdRef.current = runId;
      setCreated(false);
    }
  }, [runId]);

  if (!hasPermission(appUser, 'canWriteProduction') || !runId) {
    return null;
  }

  const handleCreateOrder = async () => {
    const trimmedBomId = (bomId || '').trim();
    if (!trimmedBomId) {
      toast.error(t('BOM을 선택하세요') || 'BOM을 선택하세요');
      return;
    }

    const confirmMsg = t('mrp.createProductionOrderConfirm') || 'MRP 결과대로 생산지시를 만듭니다. 진행할까요?';
    if (!window.confirm(confirmMsg)) {
      return;
    }

    setLoading(true);
    try {
      if (!idempotencyRef.current || idempotencyRef.current.runId !== runId) {
        idempotencyRef.current = { runId, key: crypto.randomUUID() };
      }
      const idempotencyKey = idempotencyRef.current.key;

      let foundBomId = trimmedBomId;
      let itemId = trimmedBomId;

      if (UUID_REGEX.test(trimmedBomId)) {
        try {
          const bomRes = await v2Fetch<{ id: string; item_id: string }>(
            `/api/v2/r/boms/${encodeURIComponent(trimmedBomId)}`,
            { companyId, branchId }
          );
          if (bomRes?.item_id) {
            itemId = bomRes.item_id;
            foundBomId = bomRes.id;
          }
        } catch {
          try {
            const listRes = await v2Fetch<{ rows: Array<{ id: string; item_id: string }> }>(
              `/api/v2/r/boms?item_id=${encodeURIComponent(trimmedBomId)}`,
              { companyId, branchId }
            );
            if (listRes?.rows?.[0]) {
              foundBomId = listRes.rows[0].id;
              itemId = listRes.rows[0].item_id;
            }
          } catch { /* fallback */ }
        }
      }

      await v2Fetch('/api/v2/r/production-orders', {
        method: 'POST', companyId, branchId,
        headers: { 'Idempotency-Key': idempotencyKey },
        body: JSON.stringify({
          item_id: itemId,
          bom_id: foundBomId,
          planned_quantity: String(quantity),
          due_date: dueDate,
        }),
      });

      toast.success(t('생산지시가 성공적으로 등록되었습니다.'));
      setCreated(true);
    } catch (err: any) {
      console.error(err);
      if (err?.status === 409) {
        toast.info(t('mrp.alreadyCreated') || '이미 생성된 생산지시입니다');
        return;
      }
      if (typeof err?.code === 'string' && /^HTTP_\d+$/.test(err.code)) {
        toast.error(t('서버 응답을 해석할 수 없습니다. 다시 시도하세요.') || '서버 응답을 해석할 수 없습니다. 다시 시도하세요.');
        return;
      }
      toast.error(err?.message || t('생산지시 등록 중 오류가 발생했습니다.'));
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
