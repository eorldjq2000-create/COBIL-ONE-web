'use client';

import type React from 'react';
import HrPending from './HrPending';
import { useLanguage } from '@/contexts/LanguageContext';

interface BranchManagementModalProps {
  isOpen: boolean;
  onClose: () => void;
  companyBranches: string[];
  branchCodes: Record<string, string>;
  onAddBranch: (branchName: string) => Promise<void>;
  onDeleteBranch: (branchName: string) => Promise<void>;
  onRenameBranch: (oldName: string, newName: string) => Promise<void>;
}

export default function BranchManagementModal(props: BranchManagementModalProps) {
  const { t } = useLanguage();
  if (!props.isOpen) return null;
  return <div><HrPending title={t("지점 관리·초대 코드")} actions={["지점 추가","지점명 변경","초대 코드 재발급"]} />
    <button type="button" onClick={props.onClose} className="min-h-[44px] border rounded">{t('닫기')}</button>
  </div>;
}
