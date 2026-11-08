'use client';

import type React from 'react';
import HrPending from './HrPending';

interface HrPayrollTabProps {
  payrolls: any[];
  loading: boolean;
  payday: string;
  setPayday: (payday: string) => void;
  payrollFilterMonth: string;
  setPayrollFilterMonth: (month: string) => void;
  branchFilter: string;
  setBranchFilter: (branch: string) => void;
  uniqueBranches: string[];
  visibleBranches: string[];
  expandedBranches: Record<string, boolean>;
  toggleBranch: (branch: string) => void;
  canViewAllPayroll: boolean;
  isDirectorOrAbove: boolean;
  allStaff?: any[];
  payrollSettings?: any;
  onSubmitPayroll?: (data: any) => Promise<void>;
  onSelectPayroll: (p: any) => void;
  onTogglePaid: (id: string, currentStatus: string) => void;
  onSavePayday: (payday: string) => void;
}

export function HrPayrollTab(props: HrPayrollTabProps) {
  return <div><HrPending title="급여 계산·지급" actions={["급여 등록","지급 상태 변경"]} />
  </div>;
}
