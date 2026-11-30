'use client';

import type React from 'react';
import HrPayrollList from './HrPayrollList';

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
  return <HrPayrollList month={props.payrollFilterMonth} setMonth={props.setPayrollFilterMonth} />;
}
