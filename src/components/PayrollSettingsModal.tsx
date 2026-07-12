import React, { useState, useEffect } from 'react';
import { doc, getDoc, setDoc, serverTimestamp } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { X, Save } from 'lucide-react';
import { toast } from 'sonner';

export interface PayrollSettings {
  nationalPension: number; // 국민연금 (기본 4.5)
  healthInsurance: number; // 건강보험 (기본 3.545)
  longTermCare: number;    // 장기요양 (건강보험의 12.95%)
  employmentInsurance: number; // 고용보험 (기본 0.9)
  incomeTaxRate: number;       // 소득세 (예: 3%)
  localTaxRate: number;        // 지방소득세 (소득세의 10%)
}

export const defaultPayrollSettings: PayrollSettings = {
  nationalPension: 4.5,
  healthInsurance: 3.545,
  longTermCare: 12.95,
  employmentInsurance: 0.9,
  incomeTaxRate: 3.0,
  localTaxRate: 10.0,
};

export default function PayrollSettingsModal({ companyCode, isOpen, onClose, onSaved }: {
  companyCode: string, isOpen: boolean, onClose: () => void, onSaved: (settings: PayrollSettings) => void
}) {
  const [settings, setSettings] = useState<PayrollSettings>(defaultPayrollSettings);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!isOpen) return;
    const load = async () => {
      setLoading(true);
      try {
        const d = await getDoc(doc(db, 'Companies', companyCode, 'Settings', 'Payroll'));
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
  }, [isOpen, companyCode]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await setDoc(doc(db, 'Companies', companyCode, 'Settings', 'Payroll'), {
        ...settings,
        updated_at: serverTimestamp()
      });
      toast.success("급여 공제율 설정이 저장되었습니다.");
      onSaved(settings);
      onClose();
    } catch (err: any) {
      toast.error("설정 저장 실패: " + err.message);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4">
      <div className="bg-white dark:bg-neutral-900 rounded-2xl shadow-2xl w-full max-w-md border border-gray-200 dark:border-neutral-800">
        <div className="flex items-center justify-between p-5 border-b dark:border-neutral-800">
          <h2 className="font-bold dark:text-white">급여 공제율(%) 설정</h2>
          <button onClick={onClose}><X className="w-5 h-5 text-gray-400" /></button>
        </div>
        
        {loading ? (
          <div className="p-10 text-center text-gray-500">로딩 중...</div>
        ) : (
          <form onSubmit={handleSave} className="p-5 space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="text-xs font-medium text-gray-700 dark:text-gray-300">국민연금 (%)</label>
                <input type="number" step="0.001" value={settings.nationalPension} onChange={e => setSettings(s => ({ ...s, nationalPension: Number(e.target.value) }))} className="w-full mt-1 px-3 py-2 border rounded-lg text-sm bg-transparent" />
              </div>
              <div>
                <label className="text-xs font-medium text-gray-700 dark:text-gray-300">건강보험 (%)</label>
                <input type="number" step="0.001" value={settings.healthInsurance} onChange={e => setSettings(s => ({ ...s, healthInsurance: Number(e.target.value) }))} className="w-full mt-1 px-3 py-2 border rounded-lg text-sm bg-transparent" />
              </div>
              <div>
                <label className="text-xs font-medium text-gray-700 dark:text-gray-300">장기요양보험 (건보료의 %)</label>
                <input type="number" step="0.001" value={settings.longTermCare} onChange={e => setSettings(s => ({ ...s, longTermCare: Number(e.target.value) }))} className="w-full mt-1 px-3 py-2 border rounded-lg text-sm bg-transparent" />
              </div>
              <div>
                <label className="text-xs font-medium text-gray-700 dark:text-gray-300">고용보험 (%)</label>
                <input type="number" step="0.001" value={settings.employmentInsurance} onChange={e => setSettings(s => ({ ...s, employmentInsurance: Number(e.target.value) }))} className="w-full mt-1 px-3 py-2 border rounded-lg text-sm bg-transparent" />
              </div>
              <div>
                <label className="text-xs font-medium text-gray-700 dark:text-gray-300">기본 소득세율 (%)</label>
                <input type="number" step="0.001" value={settings.incomeTaxRate} onChange={e => setSettings(s => ({ ...s, incomeTaxRate: Number(e.target.value) }))} className="w-full mt-1 px-3 py-2 border rounded-lg text-sm bg-transparent" />
              </div>
              <div>
                <label className="text-xs font-medium text-gray-700 dark:text-gray-300">지방소득세 (소득세의 %)</label>
                <input type="number" step="0.001" value={settings.localTaxRate} onChange={e => setSettings(s => ({ ...s, localTaxRate: Number(e.target.value) }))} className="w-full mt-1 px-3 py-2 border rounded-lg text-sm bg-transparent" />
              </div>
            </div>
            <div className="text-xs text-gray-500 bg-gray-50 dark:bg-neutral-800 p-3 rounded-lg mt-2">
              설정된 요율은 신규 급여 등록 시 자동 계산에 사용되며, 명세서 인쇄/엑셀 다운로드 시 과세 합계를 기준으로 세부 금액을 역산하여 표기하는 데 사용됩니다.
            </div>
            
            <div className="flex gap-3 pt-2">
              <button type="button" onClick={onClose} className="flex-1 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm">취소</button>
              <button type="submit" className="flex-1 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-sm font-medium flex justify-center items-center gap-2">
                <Save className="w-4 h-4" /> 저장
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
