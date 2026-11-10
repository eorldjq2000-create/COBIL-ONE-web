"use client";

import React, { useMemo, useState, useRef } from 'react';
import { Factory, CheckCircle2, Calendar, Loader2 } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useAuth } from '@/contexts/AuthContext';
import { useV2List } from '@/hooks/v2/useV2List';
import { calculateMpsSchedule } from '@/lib/production/mpsEngine';
import { evaluateMoldMaintenanceSafeguard } from '@/lib/production/moldMaintenanceSafeguard';
import { v2Fetch } from '@/lib/v2/client';
import { toast } from 'sonner';
import { filterAndParseDemands, extractProductionLines, getPrimaryMoldData } from './mpsRealData';
import MpsPlanRunButton from './MpsPlanRunButton';
import { MpsMoldSafeguardCard } from './MpsContent.parts';

export default function MpsContent() {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const [submitting, setSubmitting] = useState(false);
  const [confirmedPlanIds, setConfirmedPlanIds] = useState<string[]>([]);
  const confirmIdemRef = useRef<{ sig: string; key: string; confirmedAt?: string } | null>(null);

  const companyCode = appUser?.company_code;

  const { data: salesOrderRows, loading: ordersLoading } = useV2List<any>('sales-orders', { limit: 100 }, {
    companyId: companyCode || undefined,
  });
  const { data: equipmentRows, loading: equipLoading } = useV2List<any>('equipment', { limit: 100 }, {
    companyId: companyCode || undefined,
  });

  const loading = ordersLoading || equipLoading;

  const { validDemands, excludedCount } = useMemo(() => {
    return filterAndParseDemands(salesOrderRows || []);
  }, [salesOrderRows]);

  const lines = useMemo(() => {
    return extractProductionLines(equipmentRows || []);
  }, [equipmentRows]);

  const scheduledPlans = useMemo(() => {
    return calculateMpsSchedule(validDemands, lines);
  }, [validDemands, lines]);

  const primaryMold = useMemo(() => {
    return getPrimaryMoldData(equipmentRows || []);
  }, [equipmentRows]);

  const moldResult = useMemo(() => {
    return primaryMold ? evaluateMoldMaintenanceSafeguard(primaryMold) : null;
  }, [primaryMold]);

  const isConfirmDisabled = submitting || lines.length === 0 || validDemands.length === 0;

  const handleConfirmMps = async () => {
    if (!companyCode || isConfirmDisabled) return;
    setSubmitting(true);
    try {
      const confirmedAt = confirmIdemRef.current?.confirmedAt || new Date().toISOString();
      const method = 'POST';
      const path = '/api/v2/production/forecast-mps';
      const body = JSON.stringify({
        company_code: companyCode,
        action: 'confirm',
        planData: { scheduledPlans, confirmedAt },
        plans: scheduledPlans,
      });
      const sig = JSON.stringify([method, path, body]);
      if (!confirmIdemRef.current || confirmIdemRef.current.sig !== sig) {
        confirmIdemRef.current = { sig, key: crypto.randomUUID(), confirmedAt };
      }

      await v2Fetch(path, {
        method,
        companyId: companyCode,
        headers: {
          'Idempotency-Key': confirmIdemRef.current.key,
        },
        body,
      });
      confirmIdemRef.current = null;
      setConfirmedPlanIds(scheduledPlans.map((p) => p.plan_id));
      toast.success(t('MPS 주생산계획이 백엔드에 안전하게 확정 등록되었습니다!'));
    } catch (err: any) {
      console.error(err);
      toast.error(err.message || t('MPS 확정 처리 중 오류가 발생했습니다.'));
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <Loader2 className="w-6 h-6 animate-spin text-indigo-500" />
      </div>
    );
  }

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6 text-slate-800 dark:text-white text-xs">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold flex items-center gap-2">
            <Factory className="w-5 h-5 text-indigo-500" />
            {t('MES 주생산계획(MPS) & 금형 수명 관리 대시보드')}
          </h2>
          <p className="text-neutral-500 font-medium mt-0.5">{t('수주 납기일 vs 공장 캐파 자동 분배 & 예방 보전 (실시간 DB 연동)')}</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={handleConfirmMps}
            disabled={isConfirmDisabled}
            className="px-4 py-2.5 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-bold rounded-xl shadow-xs transition flex items-center gap-1.5 cursor-pointer disabled:cursor-not-allowed"
          >
            {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
            {t('MPS 주생산계획 확정')}
          </button>
          <MpsPlanRunButton planIds={confirmedPlanIds} company_code={companyCode} />
        </div>
      </div>

      <div className="bg-white dark:bg-neutral-900 p-5 rounded-2xl border border-neutral-200/70 dark:border-neutral-800 space-y-3 shadow-xs">
        <h3 className="font-bold text-sm flex items-center gap-1.5">
          <Calendar className="w-4 h-4 text-purple-500" /> {t('일별 MPS 확정 생산 일정 (라인 캐파 분배)')}
        </h3>

        {excludedCount > 0 && (
          <p className="text-[11px] text-amber-600 dark:text-amber-400 font-medium">
            {t('app.mpsExcludedOrdersNotice').replace('{count}', String(excludedCount))}
          </p>
        )}

        {lines.length === 0 ? (
          <div className="p-6 bg-neutral-50 dark:bg-neutral-800/50 rounded-xl text-center text-neutral-500 font-medium">
            {t('app.mpsNoLineCapacity')}
          </div>
        ) : validDemands.length === 0 ? (
          <div className="p-6 bg-neutral-50 dark:bg-neutral-800/50 rounded-xl text-center text-neutral-500 font-medium">
            {t('app.mpsNoConfirmedOrders')}
          </div>
        ) : (
          <div className="space-y-2">
            {scheduledPlans.map((plan) => (
              <div key={plan.plan_id} className="p-3.5 bg-neutral-50 dark:bg-neutral-800/50 rounded-xl flex items-center justify-between">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-neutral-900 dark:text-neutral-100">{plan.item_code}</span>
                    <span className="text-neutral-400 font-mono">({plan.plan_id})</span>
                    {plan.is_capacity_over && (
                      <span className="px-2 py-0.5 bg-rose-100 dark:bg-rose-950 text-rose-600 dark:text-rose-400 font-bold rounded text-[10px]">
                        {t('캐파 초과 (CAPACITY_OVER)')}
                      </span>
                    )}
                  </div>
                  <p className="text-neutral-500">
                    {t('납기일')}: {plan.scheduled_date} | {t('소요시간')}: {plan.required_hours}{t('시간')}
                  </p>
                </div>
                <span className="font-bold font-mono text-sm text-indigo-600 dark:text-indigo-400">
                  {plan.scheduled_qty.toLocaleString()} EA
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {moldResult && primaryMold && (
        <MpsMoldSafeguardCard
          moldResult={moldResult}
          primaryMold={primaryMold}
          t={t}
        />
      )}
    </div>
  );
}
