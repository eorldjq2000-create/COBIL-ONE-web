'use client';

import type React from 'react';
import HrPending from './HrPending';
import { useLanguage } from '@/contexts/LanguageContext';

interface HrPayrollFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (data: any) => Promise<any> | void;
  payrollForm: any;
  setPayrollForm: React.Dispatch<React.SetStateAction<any>>;
  staffList?: any[];
}

export function HrPayrollFormModal(props: HrPayrollFormModalProps) {
  const { t } = useLanguage();
  if (!props.isOpen) return null;
  return <div><HrPending title={t("급여 등록")} actions={["등록"]} />
    <button type="button" onClick={props.onClose} className="min-h-[44px] border rounded">{t('닫기')}</button>
  </div>;
}
