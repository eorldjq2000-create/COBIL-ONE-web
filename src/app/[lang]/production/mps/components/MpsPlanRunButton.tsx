"use client";

import React, { useState, useRef } from 'react';
import { Play, Loader2 } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { v2Fetch } from '@/lib/v2/client';
import { toast } from 'sonner';

interface MpsPlanRunButtonProps {
  planIds: string[];
  company_code?: string | null;
  onSuccess?: () => void;
}

export default function MpsPlanRunButton({ planIds, company_code, onSuccess }: MpsPlanRunButtonProps) {
  const { t } = useLanguage();
  const [running, setRunning] = useState(false);
  const runIdemRef = useRef<{ sig: string; key: string } | null>(null);

  if (!planIds || planIds.length === 0) return null;

  const handleRun = async () => {
    if (running || planIds.length === 0) return;
    setRunning(true);
    try {
      const method = 'POST';
      const path = '/api/v2/production/forecast-mps';
      const body = JSON.stringify({
        action: 'to_orders',
        company_code: company_code || undefined,
        planIds,
        plan_ids: planIds,
      });
      const sig = JSON.stringify([method, path, body]);
      if (!runIdemRef.current || runIdemRef.current.sig !== sig) {
        runIdemRef.current = { sig, key: crypto.randomUUID() };
      }

      const data = await v2Fetch<{
        results?: Array<{ status: string; unresolvedVendorCount?: number }>;
      }>(path, {
        method,
        companyId: company_code || undefined,
        headers: {
          'Idempotency-Key': runIdemRef.current.key,
        },
        body,
      });
      runIdemRef.current = null;

      const results = (data?.results || []) as Array<{
        status: string;
        unresolvedVendorCount?: number;
      }>;

      const createdCount = results.filter((r) => r.status === 'CREATED').length;
      const alreadyRunCount = results.filter((r) => r.status === 'ALREADY_RUN').length;
      const noBomCount = results.filter((r) => r.status === 'NO_BOM').length;
      const totalUnresolved = results.reduce((acc, r) => acc + (r.unresolvedVendorCount || 0), 0);

      const summaryMsg = t('초안 {created}건 · 이미 실행 {already}건 · BOM 없음 {noBom}건')
        .replace('{created}', String(createdCount || results.length || planIds.length))
        .replace('{already}', String(alreadyRunCount))
        .replace('{noBom}', String(noBomCount));

      toast.success(summaryMsg);

      if (totalUnresolved > 0) {
        toast.info(t('자재소요 화면에서 거래처를 지정하세요'));
      }

      if (onSuccess) onSuccess();
    } catch (err: any) {
      console.error('[MpsPlanRunButton] Error:', err);
      toast.error(err.message || t('제조오더 초안 생성 중 오류가 발생했습니다.'));
    } finally {
      setRunning(false);
    }
  };

  return (
    <button
      onClick={handleRun}
      disabled={running}
      className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold rounded-xl shadow-xs transition flex items-center gap-1.5 cursor-pointer disabled:cursor-not-allowed"
    >
      {running ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
      {t('제조오더 초안 만들기')}
    </button>
  );
}
