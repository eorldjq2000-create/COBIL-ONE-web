"use client";

import React from 'react';
import { X, ShieldCheck, UserCog, Settings2, Bell, Package, FileCheck } from 'lucide-react';
import { StaffUser, PermTab } from '@/hooks/useStaffManagement';
import { UserPermissions } from '@/contexts/AuthContext';
import { useLanguage } from "@/contexts/LanguageContext";

interface StaffCardModalProps {
  isOpen: boolean;
  onClose: () => void;
  user: StaffUser;
  permTab: PermTab;
  setPermTab: (tab: PermTab) => void;
  customPermissions: UserPermissions;
  setCustomPermissions: React.Dispatch<React.SetStateAction<UserPermissions>>;
  isUpdating: boolean;
  onSave: () => void;
}

export default function StaffCardModal({
  isOpen,
  onClose,
  user,
  permTab,
  setPermTab,
  customPermissions,
  setCustomPermissions,
  isUpdating,
  onSave,
}: StaffCardModalProps) {
    const { t } = useLanguage();
  if (!isOpen) return null;

  const updatePerm = (key: keyof UserPermissions, val: boolean) => {
    setCustomPermissions(p => ({ ...p, [key]: val }));
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in">
      <div className="bg-white dark:bg-neutral-900 w-full max-w-lg rounded-2xl shadow-xl overflow-hidden border border-neutral-200 dark:border-neutral-800 animate-in zoom-in-95">
        <div className="p-5 border-b border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-800/30 flex justify-between items-center">
          <div className="flex items-center gap-2.5">
            <UserCog className="w-5 h-5 text-indigo-500" />
            <h3 className="text-lg font-bold text-neutral-800 dark:text-white">{t('직원 상세 권한 설정')}</h3>
          </div>
          <button onClick={onClose} className="p-1 hover:bg-neutral-200 dark:hover:bg-neutral-800 rounded-lg text-neutral-400">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="bg-neutral-50 dark:bg-neutral-950 p-4 rounded-xl space-y-1 border border-neutral-200 dark:border-neutral-800">
            <div className="text-sm font-bold text-neutral-850 dark:text-neutral-100">{user.user_name} <span className="text-xs text-neutral-400 font-normal">({user.rank || '사원'})</span></div>
            <div className="text-xs text-neutral-500 font-mono">{user.email}</div>
            <div className="text-xs text-neutral-500">{t('소속 지점:')}<span className="font-bold text-indigo-600">{user.branch || '본사'}</span></div>
          </div>

          {/* Perm Tabs */}
          <div className="flex border-b border-neutral-200 dark:border-neutral-800 gap-1.5 text-xs font-bold">
            {[
              { id: 'basic', label: '🛡️ 기본 ERP 모듈 권한' },
              { id: 'orders', label: '📦 발주 및 결재' },
              { id: 'erp', label: '⚙️ ERP 기능 제어' },
              { id: 'alerts', label: '🔔 알람/기타 수신' }
            ].map(item => (
              <button
                key={item.id}
                onClick={() => setPermTab(item.id as PermTab)}
                className={`px-3 py-2 border-b-2 transition-all ${
                  permTab === item.id 
                    ? 'border-indigo-500 text-indigo-600 dark:text-indigo-400' 
                    : 'border-transparent text-neutral-450 hover:text-neutral-700'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <div className="space-y-4 max-h-[300px] overflow-y-auto pr-1">
            {permTab === 'basic' && (
              <div className="space-y-3">
                <div className="flex items-center justify-between p-3 bg-neutral-50 dark:bg-neutral-850/40 rounded-xl">
                  <div>
                    <div className="text-xs font-bold text-neutral-800 dark:text-neutral-200">{t('인사/급여 관리 메뉴 조회')}</div>
                    <div className="text-[10px] text-neutral-450 mt-0.5">{t('지점별 직원들의 근태 및 월급대장 열람 가능')}</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={customPermissions.canViewHR ?? false}
                    onChange={e => updatePerm('canViewHR', e.target.checked)}
                    className="w-5 h-5 rounded border-neutral-300 text-indigo-650"
                  />
                </div>

                <div className="flex items-center justify-between p-3 bg-neutral-50 dark:bg-neutral-850/40 rounded-xl">
                  <div>
                    <div className="text-xs font-bold text-neutral-800 dark:text-neutral-200">{t('영업/수금 관리 메뉴 조회')}</div>
                    <div className="text-[10px] text-neutral-450 mt-0.5">{t('매출 등록 및 수금/미수금 분석 대시보드 열람 가능')}</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={customPermissions.canViewSales ?? false}
                    onChange={e => updatePerm('canViewSales', e.target.checked)}
                    className="w-5 h-5 rounded border-neutral-300 text-indigo-650"
                  />
                </div>
              </div>
            )}

            {permTab === 'orders' && (
              <div className="space-y-3">
                <div className="flex items-center justify-between p-3 bg-neutral-50 dark:bg-neutral-850/40 rounded-xl">
                  <div>
                    <div className="text-xs font-bold text-neutral-800 dark:text-neutral-200">{t('발주 결재 승인 권한')}</div>
                    <div className="text-[10px] text-neutral-450 mt-0.5">{t('지점에서 신청된 자재 발주(BOM)를 최종 결재/반려 가능')}</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={customPermissions.canApproveOrders ?? false}
                    onChange={e => updatePerm('canApproveOrders', e.target.checked)}
                    className="w-5 h-5 rounded border-neutral-300 text-indigo-650"
                  />
                </div>
              </div>
            )}

            {permTab === 'erp' && (
              <div className="space-y-3">
                <div className="flex items-center justify-between p-3 bg-neutral-50 dark:bg-neutral-850/40 rounded-xl">
                  <div>
                    <div className="text-xs font-bold text-neutral-800 dark:text-neutral-200">{t('전 지점 통합 급여 대장 열람')}</div>
                    <div className="text-[10px] text-neutral-450 mt-0.5">{t('자신이 속하지 않은 지점의 급여 내역도 전체 조회 가능')}</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={customPermissions.canViewAllPayroll ?? false}
                    onChange={e => updatePerm('canViewAllPayroll', e.target.checked)}
                    className="w-5 h-5 rounded border-neutral-300 text-indigo-650"
                  />
                </div>
              </div>
            )}

            {permTab === 'alerts' && (
              <div className="space-y-3">
                <div className="flex items-center justify-between p-3 bg-neutral-50 dark:bg-neutral-850/40 rounded-xl">
                  <div>
                    <div className="text-xs font-bold text-neutral-800 dark:text-neutral-200">{t('재고 부족 알림 메일 수신')}</div>
                    <div className="text-[10px] text-neutral-450 mt-0.5">{t('안전재고 하한 도달 시 시스템 자동 알림 메일을 수신')}</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={customPermissions.receiveStockAlerts ?? false}
                    onChange={e => updatePerm('receiveStockAlerts', e.target.checked)}
                    className="w-5 h-5 rounded border-neutral-300 text-indigo-650"
                  />
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="p-4 bg-neutral-50 dark:bg-neutral-900/50 border-t border-neutral-200 dark:border-neutral-800 flex gap-3">
          <button type="button" onClick={onClose} className="flex-1 py-2.5 bg-white dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 rounded-xl text-xs font-bold">{t('취소')}</button>
          <button
            onClick={onSave}
            disabled={isUpdating}
            className="flex-1 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold shadow-lg disabled:opacity-50"
          >
            {isUpdating ? '저장 중...' : '설정 저장'}
          </button>
        </div>
      </div>
    </div>
  );
}
