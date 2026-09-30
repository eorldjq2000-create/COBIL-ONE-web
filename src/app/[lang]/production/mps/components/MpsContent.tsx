"use client";

import React, { useEffect, useState } from 'react';
import { Factory, Cpu, CheckCircle2, Calendar, Loader2 } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useAuth } from '@/contexts/AuthContext';
import { db } from '@/lib/firebase';
import { collection, query, where, onSnapshot, limit } from 'firebase/firestore';
import { calculateMpsSchedule, SalesOrderDemand, ProductionLineCapacity } from '@/lib/production/mpsEngine';
import { evaluateMoldMaintenanceSafeguard } from '@/lib/production/moldMaintenanceSafeguard';
import { useApiClient } from '@/lib/apiClient';
import { toast } from 'sonner';

export default function MpsContent() {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const apiFetch = useApiClient();
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [demands, setDemands] = useState<SalesOrderDemand[]>([]);
  const [equipments, setEquipments] = useState<any[]>([]);

  const lines: ProductionLineCapacity[] = [
    { line_id: 'LINE-1', line_name: '제1 메인 조립라인', max_hours_per_day: 16, hourly_output_qty: 50 },
    { line_id: 'LINE-2', line_name: '제2 보조 조립라인', max_hours_per_day: 12, hourly_output_qty: 30 },
  ];

  useEffect(() => {
    if (!appUser?.company_code) return;
    const cc = appUser.company_code;

    // 수주 및 설비 실시간 수집
    const qOrders = query(collection(db, 'Companies', cc, 'SalesOrders'), where('status', 'in', ['CONFIRMED', 'PENDING']), limit(100));
    const unsubOrders = onSnapshot(qOrders, (snap) => {
      const parsed: SalesOrderDemand[] = snap.docs.map(docSnap => {
        const d = docSnap.data();
        return {
          order_id: docSnap.id,
          item_code: d.item_code || d.product_name || 'PART-ITEM',
          qty: Number(d.qty || d.quantity || 100),
          due_date: d.due_date || d.delivery_date || new Date().toISOString().split('T')[0]
        };
      });
      setDemands(parsed.length > 0 ? parsed : [{ order_id: 'SO-2026-001', item_code: 'MOT-A100', qty: 900, due_date: '2026-08-10' }]);
      setLoading(false);
    }, (err) => {
      console.error('[MpsContent] Orders sync error:', err);
      toast.error(t('데이터를 불러오지 못했습니다'));
    });

    const qEquip = collection(db, 'Companies', cc, 'Equipments');
    const unsubEquip = onSnapshot(qEquip, (snap) => {
      setEquipments(snap.docs.map(docSnap => ({ id: docSnap.id, ...docSnap.data() })));
    }, (err) => {
      console.error('[MpsContent] Equip sync error:', err);
      toast.error(t('데이터를 불러오지 못했습니다'));
    });

    return () => {
      unsubOrders();
      unsubEquip();
    };
  }, [appUser?.company_code]);

  const scheduledPlans = calculateMpsSchedule(demands, lines);

  const primaryMold = equipments.length > 0 ? {
    equipmentId: equipments[0].id || 'EQ-MOLD-01',
    equipmentName: equipments[0].name || equipments[0].equipment_name || '프레스 금형 #1',
    currentShots: Number(equipments[0].current_shots || equipments[0].accumulated_stamping_count || 435000),
    maxShots: Number(equipments[0].max_shots || equipments[0].max_stamping_limit || 500000)
  } : {
    equipmentId: 'MOLD-LINE1-01',
    equipmentName: '자동차 범퍼 프레스 금형 #1',
    currentShots: 435000,
    maxShots: 500000
  };

  const moldResult = evaluateMoldMaintenanceSafeguard(primaryMold);

  const handleConfirmMps = async () => {
    if (!appUser?.company_code) return;
    setSubmitting(true);
    try {
      const res = await apiFetch('/api/production/mps', {
        method: 'POST',
        body: JSON.stringify({
          company_code: appUser.company_code,
          action: 'CONFIRM_MPS',
          planData: {
            scheduledPlans,
            confirmedAt: new Date().toISOString()
          },
          payload: {
            plans: scheduledPlans
          }
        })
      });
      const result = await res.json();
      if (!res.ok) throw new Error(result.error || 'MPS 확정 실패');
      toast.success('MPS 주생산계획이 백엔드에 안전하게 확정 등록되었습니다!');
    } catch (err: any) {
      console.error(err);
      toast.error(err.message || 'MPS 확정 처리 중 오류가 발생했습니다.');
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
            {t('Phase 7 MES 주생산계획(MPS) & 금형 수명 관리 대시보드')}
          </h2>
          <p className="text-neutral-500 font-medium mt-0.5">수주 납기일 vs 공장 캐파 자동 분배 & 예방 보전 (실시간 DB 연동)</p>
        </div>
        <button
          onClick={handleConfirmMps}
          disabled={submitting}
          className="px-4 py-2.5 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-bold rounded-xl shadow-xs transition flex items-center gap-1.5 cursor-pointer"
        >
          {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
          MPS 주생산계획 확정
        </button>
      </div>

      {/* 1. 라인 캐파 vs MPS 주생산계획 목록 */}
      <div className="bg-white dark:bg-neutral-900 p-5 rounded-2xl border border-neutral-200/70 dark:border-neutral-800 space-y-3 shadow-xs">
        <h3 className="font-bold text-sm flex items-center gap-1.5">
          <Calendar className="w-4 h-4 text-purple-500" /> 일별 MPS 확정 생산 일정 (라인 캐파 분배)
        </h3>
        <div className="space-y-2">
          {scheduledPlans.map((plan) => (
            <div key={plan.plan_id} className="p-3.5 bg-neutral-50 dark:bg-neutral-800/50 rounded-xl flex items-center justify-between">
              <div className="space-y-0.5">
                <div className="flex items-center gap-2">
                  <span className="font-bold text-neutral-900 dark:text-neutral-100">{plan.item_code}</span>
                  <span className="text-neutral-400 font-mono">({plan.plan_id})</span>
                  {plan.is_capacity_over && (
                    <span className="px-2 py-0.5 bg-rose-100 dark:bg-rose-950 text-rose-600 dark:text-rose-400 font-bold rounded text-[10px]">
                      캐파 초과 (CAPACITY_OVER)
                    </span>
                  )}
                </div>
                <p className="text-neutral-500">납기일: {plan.scheduled_date} | 소요시간: {plan.required_hours}시간</p>
              </div>
              <span className="font-bold font-mono text-sm text-indigo-600 dark:text-indigo-400">
                {plan.scheduled_qty.toLocaleString()} EA
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* 2. 금형 누적 타발수 & 예방 보전 알림 */}
      <div className="bg-white dark:bg-neutral-900 p-5 rounded-2xl border border-neutral-200/70 dark:border-neutral-800 space-y-3 shadow-xs">
        <div className="flex justify-between items-center">
          <h3 className="font-bold text-sm flex items-center gap-1.5">
            <Cpu className="w-4 h-4 text-amber-500" /> 금형 누적 타발수 & 예방 보전 (Stamping Counter)
          </h3>
          <span className={`px-2.5 py-1 rounded font-bold text-[11px] ${
            moldResult.badgeColor === 'rose' ? 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300' : moldResult.badgeColor === 'amber' ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300' : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
          }`}>
            {moldResult.title}
          </span>
        </div>

        <div className="p-4 bg-amber-50/60 dark:bg-amber-950/30 border border-amber-200/70 dark:border-amber-900/40 rounded-xl space-y-2">
          <div className="flex justify-between items-center font-bold">
            <span>{moldResult.equipmentName} ({moldResult.equipmentId})</span>
            <span className="font-mono text-amber-700 dark:text-amber-400">
              {primaryMold.currentShots.toLocaleString()} / {primaryMold.maxShots.toLocaleString()} 타발 ({moldResult.wearPercent}%)
            </span>
          </div>

          <div className="w-full h-3.5 bg-neutral-200 dark:bg-neutral-800 rounded-full overflow-hidden">
            <div style={{ width: `${moldResult.wearPercent}%` }} className={`h-full transition-all ${moldResult.badgeColor === 'rose' ? 'bg-rose-500' : moldResult.badgeColor === 'amber' ? 'bg-amber-500' : 'bg-emerald-500'}`} />
          </div>
          <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
            * {moldResult.guideline}
          </p>
        </div>
      </div>
    </div>
  );
}
