'use client';

import React, { useState } from 'react';
import SubscriptionGuard from "@/components/SubscriptionGuard";
import { ArrowLeft, Activity, Wrench, AlertOctagon, RefreshCw, Plus, CheckCircle2 } from "lucide-react";
import Link from "next/link";
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from "@/contexts/LanguageContext";
import { useEquipments } from '@/hooks/useEquipments';
import EquipmentCard from '@/components/production/EquipmentCard';
import { evaluateMoldMaintenanceSafeguard } from '@/lib/production/moldMaintenanceSafeguard';
import { auth } from '@/lib/firebase';
import { toast } from 'sonner';

export default function PredictiveMaintenancePage() {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const { equipments, loading, incrementShot, flushShots } = useEquipments();

  // 타발수 수동 입력 모달 상태
  const [isShotModalOpen, setIsShotModalOpen] = useState(false);
  const [selectedEqId, setSelectedEqId] = useState('');
  const [inputShots, setInputShots] = useState('150');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // 타발수 제출 핸들러 (Edge Queue + Sync)
  const handleShotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const count = Number(inputShots);
    if (!selectedEqId || isNaN(count) || count <= 0) {
      toast.error('유효한 타발수를 입력해 주세요.');
      return;
    }
    if (isSubmitting) return;
    setIsSubmitting(true);

    try {
      await incrementShot(selectedEqId, count);
      await flushShots();
      toast.success(`${selectedEqId} 장비에 ${count.toLocaleString()}회 타발 신호가 기록되었습니다.`);
      setIsShotModalOpen(false);
    } catch (err) {
      toast.error('타발수 동기화 실패');
    } finally {
      setIsSubmitting(false);
    }
  };

  // 90% 이상 마모 시 작업지시서(WorkOrders) 자동 생성 트랜잭션 API 호출
  const handleCreateWorkOrder = async (equipment: any) => {
    if (!appUser?.company_code) return;
    if (isSubmitting) return;
    setIsSubmitting(true);

    try {
      const token = await auth.currentUser?.getIdToken();
      const res = await fetch('/api/scm', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          action: 'CREATE_WORKORDER',
          company_code: appUser.company_code,
          payload: {
            orderData: {
              order_number: `WO-${equipment.id}-${Date.now().toString().slice(-4)}`,
              product_name: `[금형 정비] ${equipment.name}`,
              target_qty: 1,
              unit: '건',
              priority: 'HIGH',
              is_mold_maintenance: true,
              notes: `예지보전 알림: 현재 타발수 (${(equipment.current_shots || 0).toLocaleString()}회)가 보증 한도에 임계 접근하여 정비 요청됨.`
            }
          }
        })
      });

      const data = await res.json();
      if (data.success) {
        toast.success(`[${equipment.name}] 정비 작업지시서가 성공적으로 발행되었습니다. (칸반 자동 노출)`);
      } else {
        toast.error(data.error || '작업지시서 발행 실패');
      }
    } catch (err) {
      toast.error('작업지시서 발행 요청 중 오류가 발생했습니다.');
    } finally {
      setIsSubmitting(false);
    }
  };

  // 전체 설비 예지보전 경보 평가
  const safeguards = equipments.map(eq => evaluateMoldMaintenanceSafeguard({
    equipmentId: eq.id,
    equipmentName: eq.name,
    currentShots: eq.current_shots || 0,
    maxShots: eq.max_shots || 100000
  }));

  const criticalCount = safeguards.filter(s => s.actionType === 'CRITICAL_REPLACE').length;
  const warningCount = safeguards.filter(s => s.actionType === 'MAINTENANCE_REQUIRED').length;
  const normalCount = safeguards.filter(s => s.actionType === 'NORMAL').length;

  return (
    <SubscriptionGuard moduleId="production">
      <div className="min-h-screen bg-gray-50 dark:bg-neutral-950 p-6 space-y-6">
        <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-2xl p-6 shadow-sm">
          <div className="flex items-center gap-4">
            <Link href="/production" className="p-2.5 bg-gray-100 dark:bg-neutral-800 hover:bg-gray-200 dark:hover:bg-neutral-700 rounded-xl transition">
              <ArrowLeft className="w-5 h-5 text-gray-700 dark:text-gray-200" />
            </Link>
            <div>
              <h1 className="text-xl font-extrabold text-gray-900 dark:text-white flex items-center gap-2">
                <Wrench className="w-6 h-6 text-purple-600" />
                {t('설비 ․ 금형 예지보전 (Predictive Maintenance)')}
              </h1>
              <p className="text-xs text-gray-500 dark:text-neutral-400 mt-0.5">
                {t('2중 에지 로깅 큐 및 마모율 분석 기반의 스마트 팩토리 예방 정비 및 정비지시서 자동화')}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => flushShots()}
              className="px-3 py-2 bg-gray-100 dark:bg-neutral-800 hover:bg-gray-200 dark:hover:bg-neutral-700 text-gray-800 dark:text-neutral-200 font-bold text-xs rounded-xl flex items-center gap-1.5 transition"
            >
              <RefreshCw className="w-4 h-4 text-purple-600" />
              {t('동기화 수동 실행')}
            </button>
            <button
              onClick={() => {
                if (equipments.length > 0) {
                  setSelectedEqId(equipments[0].id);
                  setIsShotModalOpen(true);
                } else {
                  toast.error('등록된 설비가 없습니다.');
                }
              }}
              className="px-4 py-2 bg-purple-600 hover:bg-purple-700 text-white font-bold text-xs rounded-xl shadow-md shadow-purple-500/20 flex items-center gap-1.5 transition"
            >
              <Plus className="w-4 h-4" />
              {t('타발수 수동 기록')}
            </button>
          </div>
        </header>

        {/* 요약 KPI 카운터 */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="p-4 bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-2xl flex items-center justify-between shadow-sm">
            <div>
              <span className="text-xs font-bold text-gray-500 dark:text-neutral-400 block">{t('정상 가동 설비')}</span>
              <span className="text-xl font-extrabold text-emerald-600 dark:text-emerald-400">{normalCount}{t('대')}</span>
            </div>
            <div className="p-3 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-600 rounded-xl">
              <CheckCircle2 className="w-6 h-6" />
            </div>
          </div>

          <div className="p-4 bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-2xl flex items-center justify-between shadow-sm">
            <div>
              <span className="text-xs font-bold text-gray-500 dark:text-neutral-400 block">{t('예방 정비 요망')}</span>
              <span className="text-xl font-extrabold text-amber-600 dark:text-amber-400">{warningCount}{t('대')}</span>
            </div>
            <div className="p-3 bg-amber-50 dark:bg-amber-950/30 text-amber-600 rounded-xl">
              <Wrench className="w-6 h-6" />
            </div>
          </div>

          <div className="p-4 bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-2xl flex items-center justify-between shadow-sm">
            <div>
              <span className="text-xs font-bold text-gray-500 dark:text-neutral-400 block">{t('한계 도달 (교체 경보)')}</span>
              <span className="text-xl font-extrabold text-rose-600 dark:text-rose-400">{criticalCount}{t('대')}</span>
            </div>
            <div className="p-3 bg-rose-50 dark:bg-rose-950/30 text-rose-600 rounded-xl">
              <AlertOctagon className="w-6 h-6" />
            </div>
          </div>
        </div>

        {/* 경보 세이프가드 헤더 배지 */}
        {safeguards.filter(s => s.actionType !== 'NORMAL').map((sg, idx) => (
          <div key={idx} className={`p-4 rounded-2xl text-xs font-bold flex items-center justify-between shadow-sm ${
            sg.badgeColor === 'rose' ? 'bg-rose-600 text-white animate-pulse' : 'bg-amber-500 text-white'
          }`}>
            <div className="flex items-center gap-2">
              <AlertOctagon className="w-5 h-5 shrink-0" />
              <div>
                <div className="font-extrabold text-sm">{sg.title}</div>
                <div className="text-[11px] opacity-90">{sg.guideline}</div>
              </div>
            </div>
            <button
              onClick={() => {
                const eq = equipments.find(e => e.id === sg.equipmentId);
                if (eq) handleCreateWorkOrder(eq);
              }}
              className="px-3 py-1.5 bg-black/20 hover:bg-black/40 text-white text-xs font-extrabold rounded-xl transition shrink-0 ml-4"
            >
              정비지시 즉시 발행
            </button>
          </div>
        ))}

        {/* 설비 리스트 카드 그리드 */}
        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {[1, 2, 3, 4].map(i => (
              <div key={i} className="h-48 bg-neutral-200 dark:bg-neutral-800 rounded-2xl animate-pulse" />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {equipments.map(eq => (
              <EquipmentCard
                key={eq.id}
                equipment={eq}
                onSimulateShot={(id, count) => {
                  setSelectedEqId(id);
                  setInputShots(String(count));
                  setIsShotModalOpen(true);
                }}
                onCreateWorkOrder={handleCreateWorkOrder}
              />
            ))}

            {equipments.length === 0 && (
              <div className="col-span-full p-12 text-center bg-white dark:bg-neutral-900 border border-dashed border-gray-300 dark:border-neutral-800 rounded-2xl text-gray-400 text-sm font-bold">
                등록된 생산 설비가 없습니다.
              </div>
            )}
          </div>
        )}

        {/* 타발수 수동 기록 모달 */}
        {isShotModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
            <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 w-full max-w-md rounded-2xl p-6 shadow-xl space-y-4">
              <h3 className="font-bold text-base text-gray-900 dark:text-white flex items-center gap-2">
                <Activity className="w-5 h-5 text-purple-600" />
                {t('설비 타발수 수동 입력')}
              </h3>

              <form onSubmit={handleShotSubmit} className="space-y-4">
                <div>
                  <label className="block text-xs font-bold text-gray-500 mb-1">{t('대상 설비 선택')}</label>
                  <select
                    value={selectedEqId}
                    onChange={(e) => setSelectedEqId(e.target.value)}
                    className="w-full p-2.5 rounded-xl border border-gray-200 dark:border-neutral-800 bg-transparent text-sm font-medium text-gray-900 dark:text-white"
                  >
                    {equipments.map(eq => (
                      <option key={eq.id} value={eq.id}>{eq.name} ({eq.id})</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-gray-500 mb-1">{t('누적시킬 타발수 (회)')}</label>
                  <input
                    type="number"
                    min="1"
                    value={inputShots}
                    onChange={(e) => setInputShots(e.target.value)}
                    className="w-full p-2.5 rounded-xl border border-gray-200 dark:border-neutral-800 bg-transparent text-sm font-bold text-purple-600 dark:text-purple-400"
                    required
                  />
                </div>

                <div className="flex justify-end gap-2 pt-2 border-t border-gray-100 dark:border-neutral-800">
                  <button
                    type="button"
                    onClick={() => setIsShotModalOpen(false)}
                    disabled={isSubmitting}
                    className="px-4 py-2 text-xs font-bold text-gray-600 border border-gray-200 dark:border-neutral-800 rounded-xl hover:bg-gray-100 transition disabled:opacity-50"
                  >
                    {t('취소')}
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="px-4 py-2 text-xs font-bold bg-purple-600 hover:bg-purple-700 text-white rounded-xl shadow-sm transition disabled:opacity-50"
                  >
                    {isSubmitting ? "기록 중..." : t('타발수 기록')}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    </SubscriptionGuard>
  );
}
