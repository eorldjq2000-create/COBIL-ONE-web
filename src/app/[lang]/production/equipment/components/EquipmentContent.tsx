'use client';

import React, { useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from "@/contexts/LanguageContext";
import { useEquipments } from '@/hooks/useEquipments';
import EquipmentCard from '@/components/production/EquipmentCard';
import EquipmentKpiSummary from '@/components/production/EquipmentKpiSummary';
import ManualShotModal from '@/components/production/ManualShotModal';
import MicroStopModal from './MicroStopModal';
import PredictiveMaintenanceHeader from '@/components/production/PredictiveMaintenanceHeader';
import { evaluateMoldMaintenanceSafeguard } from '@/lib/production/moldMaintenanceSafeguard';
import { useApiClient } from '@/lib/apiClient';
import { AlertTriangle } from 'lucide-react';
import { toast } from 'sonner';
import EquipmentPmPanel from './EquipmentPmPanel';
import OeeRecordPanel from './OeeRecordPanel';

export default function EquipmentContent() {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const apiFetch = useApiClient();
  const { equipments, loading, incrementShot, flushShots } = useEquipments();

  // 타발수 수동 입력 모달 상태
  const [isShotModalOpen, setIsShotModalOpen] = useState(false);
  const [selectedEqId, setSelectedEqId] = useState('');
  const [inputShots, setInputShots] = useState('150');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // 미세 정지 기록 모달 상태
  const [isMicroStopModalOpen, setIsMicroStopModalOpen] = useState(false);
  const [microStopEqId, setMicroStopEqId] = useState('');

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
    } catch {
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
      const res = await apiFetch('/api/scm', {
        method: 'POST',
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
    } catch {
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

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-neutral-950 p-6 space-y-6">
      <PredictiveMaintenanceHeader
        onFlushShots={() => flushShots()}
        onOpenShotModal={() => {
          if (equipments.length > 0) {
            setSelectedEqId(equipments[0].id);
            setIsShotModalOpen(true);
          } else {
            toast.error('등록된 설비가 없습니다.');
          }
        }}
      />

      {/* 요약 KPI 카운터 및 경보 배지 */}
      <EquipmentKpiSummary
        safeguards={safeguards}
        equipments={equipments}
        onCreateWorkOrder={handleCreateWorkOrder}
      />
      <EquipmentPmPanel />
      <OeeRecordPanel equipments={equipments} />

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
            <div key={eq.id} className="flex flex-col space-y-2">
              <EquipmentCard
                equipment={eq}
                onSimulateShot={(id, count) => {
                  setSelectedEqId(id);
                  setInputShots(String(count));
                  setIsShotModalOpen(true);
                }}
                onCreateWorkOrder={handleCreateWorkOrder}
              />
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => {
                    setMicroStopEqId(eq.id);
                    setIsMicroStopModalOpen(true);
                  }}
                  className="px-3 py-1.5 text-xs font-semibold bg-rose-50 hover:bg-rose-100 text-rose-600 dark:bg-rose-950/30 dark:hover:bg-rose-900/40 dark:text-rose-400 rounded-lg border border-rose-200 dark:border-rose-900/50 transition-colors flex items-center gap-1.5"
                >
                  <AlertTriangle className="w-3.5 h-3.5" />
                  {t('정지 기록')}
                </button>
              </div>
            </div>
          ))}

          {equipments.length === 0 && (
            <div className="col-span-full p-12 text-center bg-white dark:bg-neutral-900 border border-dashed border-gray-300 dark:border-neutral-800 rounded-2xl text-gray-400 text-sm font-bold">
              {t('등록된 생산 설비가 없습니다.')}
            </div>
          )}
        </div>
      )}

      {/* 타발수 수동 기록 모달 */}
      <ManualShotModal
        isOpen={isShotModalOpen}
        onClose={() => setIsShotModalOpen(false)}
        equipments={equipments}
        selectedEqId={selectedEqId}
        setSelectedEqId={setSelectedEqId}
        inputShots={inputShots}
        setInputShots={setInputShots}
        onSubmit={handleShotSubmit}
        isSubmitting={isSubmitting}
      />

      {/* 미세 정지 기록 모달 */}
      <MicroStopModal
        isOpen={isMicroStopModalOpen}
        onClose={() => setIsMicroStopModalOpen(false)}
        equipments={equipments}
        selectedEqId={microStopEqId || (equipments[0]?.id ?? '')}
        setSelectedEqId={setMicroStopEqId}
      />
    </div>
  );
}
