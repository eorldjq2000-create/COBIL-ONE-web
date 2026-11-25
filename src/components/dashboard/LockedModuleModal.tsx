"use client"

import { Lock } from "lucide-react"
import { useLanguage } from "@/contexts/LanguageContext";
import ModalPortal from '@/components/common/ModalPortal';
import { isLocalInstallMode } from "@/lib/local/localMode";

interface LockedModuleModalProps {
  lockedModule: { id: string; name: string } | null
  onClose: () => void
  routerPush: (path: string) => void
}

export default function LockedModuleModal({
  lockedModule,
  onClose,
  routerPush
}: LockedModuleModalProps) {
    const { t } = useLanguage();
  if (isLocalInstallMode() || !lockedModule) return null

  return (
    <ModalPortal>
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in">
      <div className="bg-white dark:bg-neutral-900 w-full max-w-sm rounded-2xl shadow-2xl border border-neutral-100 dark:border-neutral-800 overflow-hidden transform scale-95 animate-in zoom-in-95 duration-200">
        <div className="p-6 text-center space-y-4">
          <div className="w-16 h-16 bg-orange-100 dark:bg-orange-950/40 rounded-full flex items-center justify-center mx-auto text-orange-500">
            <Lock className="w-8 h-8" />
          </div>
          <div className="space-y-1">
            <h3 className="text-lg font-black text-neutral-950 dark:text-white">{t('잠겨있는 모듈입니다')}</h3>
            <p className="text-xs text-neutral-500">"{lockedModule.name}{t('" 모듈은 현재 구독되지 않았습니다.')}</p>
          </div>
          <div className="bg-neutral-50 dark:bg-neutral-950 p-4 rounded-xl text-left border border-neutral-100 dark:border-neutral-850">
            <p className="text-xs text-neutral-600 dark:text-neutral-400 leading-relaxed font-semibold">
              {lockedModule.id === "finance" && "스마트 회계 & 자금: 실시간 전표 등록, 대부/차입금 상환 분개 통제, 세무 통계 자동 추출 시스템"}
              {lockedModule.id === "sales" && "영업 & 구매 사이클: 거래처 수금 관리, 외상매출금/미수금 자동 정산, 확정 발주 이메일 일괄 전송"}
              {lockedModule.id === "production" && "MES 생산 & 다단계 BOM: 자재 명세서(BOM) 설계 및 1-2단계 가공 공정 제어, 공정 완료 실시간 보고"}
              {lockedModule.id === "hr" && "인사 & 급여 관리: 소속 직원 인사 대장, 급여 대장 명세표 자동 생성 및 4대보험 원천징수 계산기"}
              {lockedModule.id === "approval" && "다목적 전자결재: 기안 상신서 등록, 다자간 승인/반려 제어, 전 지점별 결재 이력 모니터링"}
            </p>
          </div>
        </div>
        <div className="p-4 bg-neutral-50 dark:bg-neutral-950 border-t border-neutral-100 dark:border-neutral-800 flex gap-3">
          <button
            onClick={onClose}
            className="flex-1 py-2.5 bg-white dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 hover:bg-neutral-50 dark:hover:bg-neutral-750 text-neutral-700 dark:text-neutral-300 font-bold rounded-xl text-xs transition-colors"
          >
            {t('닫기')}</button>
          <button
            onClick={() => {
              onClose()
              routerPush("/settings/billing")
            }}
            className="flex-1 py-2.5 bg-orange-500 hover:bg-orange-600 text-white font-bold rounded-xl text-xs transition-colors shadow-lg shadow-orange-500/20"
          >
            {t('구독 해제하러 가기')}</button>
        </div>
      </div>
    </div>
    </ModalPortal>
  )
}
