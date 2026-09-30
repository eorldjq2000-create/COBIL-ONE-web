import React, { useEffect, useState } from "react";
import { X } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import ModalPortal from "@/components/common/ModalPortal";
import { useAuth } from "@/contexts/AuthContext";
import { collection, query, where, getDocs } from "firebase/firestore";
import { db } from "@/lib/firebase";

interface HrPayrollFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (data: any) => Promise<any> | void;
  payrollForm: any;
  setPayrollForm: React.Dispatch<React.SetStateAction<any>>;
  staffList?: any[];
}

export function HrPayrollFormModal({
  isOpen,
  onClose,
  onSubmit,
  payrollForm,
  setPayrollForm,
  staffList,
}: HrPayrollFormModalProps) {
  const { t, formatCurrency } = useLanguage();
  const { appUser } = useAuth();
  const [internalStaff, setInternalStaff] = useState<any[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => { if (!isOpen) setIsSubmitting(false); }, [isOpen]);

  useEffect(() => {
    if (!isOpen || !appUser?.company_code || !db) return;
    if (staffList && staffList.length > 0) return;

    let isMounted = true;
    const fetchStaff = async () => {
      try {
        const q = query(collection(db, "Users"), where("company_code", "==", appUser.company_code));
        const snap = await getDocs(q);
        if (isMounted) {
          setInternalStaff(snap.docs.map(doc => {
            const d = doc.data();
            return {
              uid: doc.id,
              name: d.name || d.user_name || "직원",
              user_name: d.user_name || d.name || "직원",
              rank: d.rank || "사원",
              branch: d.branch || "본사",
            };
          }));
        }
      } catch (err) {
        console.error("Failed to fetch staff for payroll modal:", err);
      }
    };
    fetchStaff();
    return () => { isMounted = false; };
  }, [isOpen, appUser?.company_code, staffList]);

  if (!isOpen) return null;

  const availableStaff = (staffList && staffList.length > 0) ? staffList : internalStaff;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payrollForm.employee_uid || isSubmitting) return;
    setIsSubmitting(true);
    try {
      await onSubmit(payrollForm);
      onClose();
    } catch {
      // 실패 시 모달 유지, 오류는 handlePayroll 이 토스트
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <ModalPortal>
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="bg-white dark:bg-neutral-900 rounded-2xl shadow-2xl w-full max-w-md border border-gray-200 dark:border-neutral-800 overflow-hidden">
        <div className="flex items-center justify-between p-5 border-b dark:border-neutral-800">
          <h2 className="font-bold dark:text-white">{t('급여 명세 등록')}</h2>
          <button onClick={onClose} disabled={isSubmitting} className="cursor-pointer disabled:opacity-50">
            <X className="w-5 h-5 text-gray-400 hover:text-gray-600" />
          </button>
        </div>
        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div>
            <label htmlFor="hrpayrollformmodal-select-staff" className="text-sm font-medium text-gray-700 dark:text-gray-300">{t('지급 대상 임직원 *')}</label>
            <select
              id="hrpayrollformmodal-select-staff"
              required
              value={payrollForm.employee_uid || ""}
              onChange={(e) => {
                const selectedUid = e.target.value;
                const found = availableStaff.find((s: any) => (s.uid || s.id) === selectedUid);
                setPayrollForm((p: any) => ({ ...p, employee_uid: selectedUid, employee_name: found ? (found.user_name || found.name || "") : "" }));
              }}
              className="w-full mt-1 px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-transparent"
            >
              <option value="">{t('선택하세요')}</option>
              {availableStaff.map((s: any) => (
                <option key={s.uid || s.id} value={s.uid || s.id}>
                  {s.user_name || s.name || "직원"}{s.rank ? ` (${s.rank})` : ""}{s.branch ? ` - ${s.branch}` : ""}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="hrpayrollformmodal-input-2" className="text-sm font-medium text-gray-700 dark:text-gray-300">{t('귀속 연월')}</label>
            <input id="hrpayrollformmodal-input-2"
              type="month"
              value={payrollForm.month}
              onChange={(e) => setPayrollForm((p: any) => ({ ...p, month: e.target.value }))}
              className="w-full mt-1 px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-transparent font-semibold"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="hrpayrollformmodal-3000000-3" className="text-sm font-medium text-gray-700 dark:text-gray-300">{t('기본급 (원) *')}</label>
              <input id="hrpayrollformmodal-3000000-3"
                type="number"
                required
                placeholder="3000000"
                value={payrollForm.base_salary}
                onChange={(e) => setPayrollForm((p: any) => ({ ...p, base_salary: e.target.value }))}
                className="w-full mt-1 px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-transparent"
              />
            </div>
            <div>
              <label htmlFor="hrpayrollformmodal-300000-4" className="text-sm font-medium text-gray-700 dark:text-gray-300">{t('상여금 (원)')}</label>
              <input id="hrpayrollformmodal-300000-4"
                type="number"
                placeholder="300000"
                value={payrollForm.bonus}
                onChange={(e) => setPayrollForm((p: any) => ({ ...p, bonus: e.target.value }))}
                className="w-full mt-1 px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-transparent"
              />
            </div>
          </div>
          <div>
            <label htmlFor="hrpayrollformmodal-350000-5" className="text-sm font-medium text-gray-700 dark:text-gray-300">{t('공제액 (원)')}</label>
            <input id="hrpayrollformmodal-350000-5"
              type="number"
              placeholder="350000"
              value={payrollForm.deduction}
              onChange={(e) => setPayrollForm((p: any) => ({ ...p, deduction: e.target.value }))}
              className="w-full mt-1 px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-transparent"
            />
          </div>
          <div>
            <label htmlFor="hrpayrollformmodal-input-6" className="text-sm font-medium text-gray-700 dark:text-gray-300">{t('비고 (메모)')}</label>
            <input id="hrpayrollformmodal-input-6"
              type="text"
              value={payrollForm.memo}
              onChange={(e) => setPayrollForm((prev: any) => ({ ...prev, memo: e.target.value }))}
              className="w-full mt-1 px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-transparent"
              placeholder={t('예: 야근 수당 포함')}
            />
          </div>
          {payrollForm.base_salary && (
            <div className="bg-indigo-50 dark:bg-indigo-900/20 rounded-lg p-3 text-sm text-indigo-700 dark:text-indigo-300">
              {t('예상 실수령액:')}{" "}
              <b>
                {formatCurrency((
                  Number(payrollForm.base_salary) +
                  Number(payrollForm.bonus || 0) -
                  Number(payrollForm.deduction || 0)
                ))}
              </b>
            </div>
          )}
          <div className="flex gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="flex-1 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm font-medium cursor-pointer disabled:opacity-50"
            >
              {t('취소')}
            </button>
            <button
              type="submit"
              disabled={!payrollForm.employee_uid || isSubmitting}
              className="flex-1 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed text-white rounded-lg text-sm font-medium cursor-pointer"
            >
              {t('등록')}
            </button>
          </div>
        </form>
      </div>
    </div>
    </ModalPortal>
  );
}
