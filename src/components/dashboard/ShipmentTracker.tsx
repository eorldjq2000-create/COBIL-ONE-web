 "use client";

import React from "react";
import { CheckCircle2, Circle, Truck, Package, PackageOpen, Award, ArrowRight } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";

interface StatusHistoryEntry {
  status: string;
  updated_at: string;
  processor_id: string;
  details?: string;
}

interface ShipmentTrackerProps {
  shipmentId: string;
  statusHistory: StatusHistoryEntry[];
}

const STEPS = [
  { key: "READY", label: "출하 대기", icon: PackageOpen },
  { key: "PICKING", label: "피킹 작업", icon: Package },
  { key: "PACKED", label: "포장 완료", icon: ArrowRight },
  { key: "SHIPPED", label: "배송중", icon: Truck },
  { key: "DELIVERED", label: "배송 완료", icon: Award }
];

export const ShipmentTracker: React.FC<ShipmentTrackerProps> = ({ shipmentId, statusHistory }) => {
    const { t, formatCurrency } = useLanguage();
  const getStepIndex = (status: string) => {
    return STEPS.findIndex(step => step.key === status);
  };

  const getStatusDetail = (stepKey: string) => {
    return statusHistory.find(entry => entry.status === stepKey);
  };

  const currentStatus = statusHistory[statusHistory.length - 1]?.status || "READY";
  const currentStepIndex = getStepIndex(currentStatus);

  return (
    <div className="p-6 rounded-[24px] border border-white/20 bg-white/10 backdrop-blur-xl shadow-xl text-slate-800 dark:text-white transition-all hover:shadow-2xl">
      <div className="flex justify-between items-center mb-6">
        <div>
          <span className="text-xs uppercase tracking-widest text-indigo-500 font-semibold">{t('출하 송장 번호')}</span>
          <h4 className="text-lg font-bold font-mono">{shipmentId}</h4>
        </div>
        <div className="px-3 py-1 text-xs rounded-full bg-indigo-500/20 text-indigo-400 font-medium border border-indigo-500/30 animate-pulse">
          {t('실시간 배송 추적 중')}</div>
      </div>

      {/* 가로 타임라인 바 */}
      <div className="relative flex justify-between items-center mb-8 px-4">
        {/* 진행 선 */}
        <div className="absolute left-8 right-8 top-1/2 -translate-y-1/2 h-1 bg-slate-200 dark:bg-slate-700/50 -z-10 rounded-full overflow-hidden">
          <div 
            className="h-full bg-gradient-to-r from-indigo-500 to-pink-500 transition-all duration-700 ease-in-out"
            style={{ width: `${(currentStepIndex / (STEPS.length - 1)) * 100}%` }}
          />
        </div>

        {/* 단계별 노드 */}
        {STEPS.map((step, idx) => {
          const isCompleted = idx < currentStepIndex;
          const isCurrent = idx === currentStepIndex;
          const isPending = idx > currentStepIndex;
          const StepIcon = step.icon;
          const history = getStatusDetail(step.key);

          return (
            <div key={step.key} className="flex flex-col items-center relative group">
              {/* 노드 원 */}
              <div 
                className={`w-12 h-12 rounded-full flex items-center justify-center border transition-all duration-300 ${
                  isCompleted 
                    ? "bg-gradient-to-tr from-indigo-500 to-pink-500 text-white border-none shadow-lg shadow-indigo-500/30 scale-105"
                    : isCurrent
                      ? "bg-white dark:bg-slate-800 text-indigo-500 border-2 border-indigo-500 shadow-md scale-110"
                      : "bg-slate-100 dark:bg-slate-800 text-slate-400 border-slate-200 dark:border-slate-700"
                }`}
              >
                <StepIcon className="w-5 h-5" />
              </div>

              {/* 텍스트 라벨 */}
              <span className={`text-xs mt-3 font-semibold ${isCurrent ? "text-indigo-500 font-bold" : "text-slate-500 dark:text-slate-400"}`}>
                {step.label}
              </span>

              {/* 시간 기록 */}
              {history && (
                <span className="text-[10px] text-slate-400 font-mono mt-1">
                  {new Date(history.updated_at).toLocaleTimeString([], { timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit' })}
                </span>
              )}

              {/* 툴팁 마이크로 인터랙션 */}
              {history?.processor_id && (
                <div className="absolute bottom-full mb-2 hidden group-hover:block bg-slate-900 text-white text-[10px] py-1 px-2 rounded-md shadow-md whitespace-nowrap z-50">
                  {t('담당:')}{history.processor_id}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* 하단 세부 타임라인 이력 목록 */}
      <div className="border-t border-white/10 pt-4">
        <h5 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-3">{t('처리 이력 타임라인')}</h5>
        <div className="space-y-3">
          {[...statusHistory].reverse().map((entry, idx) => (
            <div key={idx} className="flex items-start space-x-3 text-sm">
              <CheckCircle2 className="w-4 h-4 text-emerald-500 mt-0.5 flex-shrink-0" />
              <div className="flex-1">
                <div className="flex justify-between items-center">
                  <span className="font-semibold text-slate-700 dark:text-slate-200">
                    {STEPS.find(s => s.key === entry.status)?.label || entry.status}
                  </span>
                  <span className="text-[11px] text-slate-400 font-mono">
                    {new Date(entry.updated_at).toLocaleString(undefined, { timeZone: 'Asia/Seoul' })}
                  </span>
                </div>
                <p className="text-xs text-slate-400 mt-0.5">
                  {t('처리 사원:')}{entry.processor_id} {entry.details ? `| 사유: ${entry.details}` : ""}
                </p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
export default ShipmentTracker;
