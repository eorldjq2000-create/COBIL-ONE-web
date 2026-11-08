'use client';

import type { EmploymentContract } from '@/hooks/hr/useEmploymentContracts';
import HrPending from '@/components/hr/HrPending';
import { useLanguage } from '@/contexts/LanguageContext';

export default function ContractPrintModal(_props: { contract: EmploymentContract; onClose: () => void }) {
  const { t } = useLanguage();
  return <HrPending title={t("계약서 인쇄")} actions={['인쇄']} />;
}
