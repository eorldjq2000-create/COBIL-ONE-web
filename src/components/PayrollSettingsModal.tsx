"use client";

import React, { useState, useEffect } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { isLocalInstallMode } from '@/lib/local/localMode';
import { X, Save } from 'lucide-react';
import { toast } from 'sonner';
import { useLanguage } from "@/contexts/LanguageContext";
import { useApiClient } from "@/lib/apiClient";
import { getStatutoryRates } from '@/lib/payroll/statutoryRates';
import ModalPortal from '@/components/common/ModalPortal';

export interface PayrollSettings {
  nationalPension?: number | null; // 비우면 지급일 기준 법정 요율 자동 적용
  healthInsurance?: number | null; // 비우면 지급일 기준 법정 요율 자동 적용
  longTermCare?: number | null;    // 비우면 지급일 기준 법정 요율 자동 적용
  employmentInsurance?: number | null; // 비우면 지급일 기준 법정 요율 자동 적용
  incomeTaxRate?: number;      // 소득세율 (간이세액표 전환 이전 저장값 호환용 선택 필드)
  localTaxRate: number;        // 지방소득세 (소득세의 10%)
  isFiveOrMore: boolean;       // 상시근로자 5인 이상 여부 (가산수당 적용 여부)
}

export const defaultPayrollSettings: PayrollSettings = {
  localTaxRate: 10.0,
  isFiveOrMore: true,
};

export default function PayrollSettingsModal({ company_code, isOpen, onClose, onSaved }: {
  company_code: string, isOpen: boolean, onClose: () => void, onSaved: (settings: PayrollSettings) => void
}) {
  const { t } = useLanguage();
  const apiFetch = useApiClient();
  const currentRates = getStatutoryRates(new Date());
  const [settings, setSettings] = useState<PayrollSettings>(defaultPayrollSettings);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!isOpen) return;
    if (isLocalInstallMode() || !db) {
      setLoading(false);
      return;
    }
    const load = async () => {
      setLoading(true);
      try {
        const d = await getDoc(doc(db, 'Companies', company_code, 'Settings', 'Payroll'));
        if (d.exists()) {
          setSettings({ ...defaultPayrollSettings, ...d.data() });
        }
      } catch (err) {
        console.error(err);
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [isOpen, company_code]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiFetch("/api/hr/payroll-settings", {
        method: "POST",
        body: JSON.stringify({ settings })
      });
      if (!res.ok) throw new Error("API 요청 실패");
      
      toast.success("급여 공제율 설정이 저장되었습니다.");
      onSaved(settings);
      onClose();
    } catch (err: any) {
      toast.error("설정 저장 실패: " + err.message);
    }
  };

  if (!isOpen) return null;

  return (
    <ModalPortal>
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4">
      <div className="bg-white dark:bg-neutral-900 rounded-2xl shadow-2xl w-full max-w-md border border-gray-200 dark:border-neutral-800">
        <div className="flex items-center justify-between p-5 border-b dark:border-neutral-800">
          <h2 className="font-bold dark:text-white">{t('급여 공제율(%) 설정')}</h2>
          <button onClick={onClose} aria-label={t('닫기')}><X className="w-5 h-5 text-gray-400" /></button>
        </div>
        
        {loading ? (
          <div className="p-10 text-center text-gray-500">{t('로딩 중...')}</div>
        ) : (
          <form onSubmit={handleSave} className="p-5 space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label htmlFor="payrollsettingsmodal-input-1" className="text-xs font-medium text-gray-700 dark:text-gray-300">{t('국민연금 (%)')}</label>
                <input
                  id="payrollsettingsmodal-input-1"
                  type="number"
                  step="0.001"
                  value={settings.nationalPension ?? ''}
                  onChange={e => setSettings(s => ({ ...s, nationalPension: e.target.value === '' ? null : Number(e.target.value) }))}
                  placeholder={String(Number((currentRates.pensionRate * 100).toFixed(4)))}
                  className="w-full mt-1 px-3 py-2 border rounded-lg text-sm bg-transparent"
                />
              </div>
              <div>
                <label htmlFor="payrollsettingsmodal-input-2" className="text-xs font-medium text-gray-700 dark:text-gray-300">{t('건강보험 (%)')}</label>
                <input
                  id="payrollsettingsmodal-input-2"
                  type="number"
                  step="0.001"
                  value={settings.healthInsurance ?? ''}
                  onChange={e => setSettings(s => ({ ...s, healthInsurance: e.target.value === '' ? null : Number(e.target.value) }))}
                  placeholder={String(Number((currentRates.healthRate * 100).toFixed(4)))}
                  className="w-full mt-1 px-3 py-2 border rounded-lg text-sm bg-transparent"
                />
              </div>
              <div>
                <label htmlFor="payrollsettingsmodal-input-3" className="text-xs font-medium text-gray-700 dark:text-gray-300">{t('장기요양보험 (건보료의 %)')}</label>
                <input
                  id="payrollsettingsmodal-input-3"
                  type="number"
                  step="0.001"
                  value={settings.longTermCare ?? ''}
                  onChange={e => setSettings(s => ({ ...s, longTermCare: e.target.value === '' ? null : Number(e.target.value) }))}
                  placeholder={String(Number((currentRates.longTermCareRate * 100).toFixed(4)))}
                  className="w-full mt-1 px-3 py-2 border rounded-lg text-sm bg-transparent"
                />
              </div>
              <div>
                <label htmlFor="payrollsettingsmodal-input-4" className="text-xs font-medium text-gray-700 dark:text-gray-300">{t('고용보험 (%)')}</label>
                <input
                  id="payrollsettingsmodal-input-4"
                  type="number"
                  step="0.001"
                  value={settings.employmentInsurance ?? ''}
                  onChange={e => setSettings(s => ({ ...s, employmentInsurance: e.target.value === '' ? null : Number(e.target.value) }))}
                  placeholder={String(Number((currentRates.employmentRate * 100).toFixed(4)))}
                  className="w-full mt-1 px-3 py-2 border rounded-lg text-sm bg-transparent"
                />
              </div>
              <div>
                <label htmlFor="payrollsettingsmodal-input-6" className="text-xs font-medium text-gray-700 dark:text-gray-300">{t('지방소득세 (소득세의 %)')}</label>
                <input id="payrollsettingsmodal-input-6" type="number" step="0.001" value={settings.localTaxRate} onChange={e => setSettings(s => ({ ...s, localTaxRate: Number(e.target.value) }))} className="w-full mt-1 px-3 py-2 border rounded-lg text-sm bg-transparent" />
              </div>
              <div className="col-span-2 p-2.5 bg-blue-50 dark:bg-blue-950/30 rounded-lg text-xs text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
                {t('근로소득세는 국세청 간이세액표로 자동 계산(공제대상가족·자녀·원천징수 비율은 급여명세서에서)')}
              </div>
              <div className="col-span-2 text-xs text-gray-500 dark:text-gray-400">
                {t('비워 두면 지급일 기준 법정 요율이 자동 적용됩니다.')}
              </div>
            </div>
            
            <div className="mt-4 p-3 bg-indigo-50 dark:bg-indigo-900/20 rounded-lg border border-indigo-100 dark:border-indigo-800">
              <label className="flex items-center gap-2 cursor-pointer">
                <input 
                  type="checkbox" 
                  checked={settings.isFiveOrMore} 
                  onChange={e => setSettings(s => ({ ...s, isFiveOrMore: e.target.checked }))} 
                  className="w-4 h-4 text-indigo-600 rounded border-gray-300 focus:ring-indigo-500"
                />
                <span className="text-sm font-semibold text-indigo-900 dark:text-indigo-100">{t('상시근로자 5인 이상 사업장입니다.')}</span>
              </label>
              <p className="mt-1 ml-6 text-xs text-indigo-700/80 dark:text-indigo-300">
                {t('체크 해제 시 5인 미만 사업장으로 간주되어, 연장/야간/휴일근로 시 1.5배 가산수당 대신 1.0배(통상임금)로만 계산됩니다.')}</p>
            </div>

            <div className="text-xs text-gray-500 bg-gray-50 dark:bg-neutral-800 p-3 rounded-lg mt-2">
              {t('설정된 요율은 신규 급여 등록 시 자동 계산에 사용되며, 명세서 인쇄/엑셀 다운로드 시 과세 합계를 기준으로 분배 금액을 역산하여 표기하는 데 사용됩니다.')}</div>
            
            <div className="flex gap-3 pt-2">
              <button type="button" onClick={onClose} className="flex-1 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm">{t('취소')}</button>
              <button type="submit" className="flex-1 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-sm font-medium flex justify-center items-center gap-2">
                <Save className="w-4 h-4" /> {t('저장')}</button>
            </div>
          </form>
        )}
      </div>
    </div>
    </ModalPortal>
  );
}
