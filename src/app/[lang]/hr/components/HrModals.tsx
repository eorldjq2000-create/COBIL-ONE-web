"use client";

import React from "react";
import PayrollSettingsModal from "@/components/PayrollSettingsModal";
import PayStubViewer from "@/components/PayStubViewer";
import { HrPayrollFormModal } from "@/components/hr/HrPayrollFormModal";
import { HrLeaveFormModal } from "@/components/hr/HrLeaveFormModal";
import { useHrDashboard } from "@/hooks/useHrDashboard";

interface HrModalsProps {
  hr: ReturnType<typeof useHrDashboard>;
  company_code: string;
  companyName: string;
}

export function HrModals({ hr, company_code, companyName }: HrModalsProps) {
  return (
    <>
      <HrPayrollFormModal
        isOpen={hr.showPayrollForm}
        onClose={() => hr.setShowPayrollForm(false)}
        onSubmit={hr.handlePayroll}
        payrollForm={hr.payrollForm}
        setPayrollForm={hr.setPayrollForm}
      />

      <HrLeaveFormModal
        isOpen={hr.showLeaveForm}
        onClose={() => hr.setShowLeaveForm(false)}
        onSubmit={hr.handleLeave}
        leaveForm={hr.leaveForm}
        setLeaveForm={hr.setLeaveForm}
      />

      <PayrollSettingsModal
        company_code={company_code}
        isOpen={hr.showPayrollSettings}
        onClose={() => hr.setShowPayrollSettings(false)}
        onSaved={hr.setPayrollSettings}
      />

      <PayStubViewer
        company_code={company_code}
        payroll={hr.selectedPayroll}
        settings={hr.payrollSettings}
        isOpen={hr.showPayStubViewer}
        onClose={() => hr.setShowPayStubViewer(false)}
        companyName={companyName}
      />
    </>
  );
}
