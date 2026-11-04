import React from "react";
import EducationComplianceWidget from "@/components/hr/EducationComplianceWidget";
import SeverancePanel from "@/components/hr/compliance/SeverancePanel";
import LaborCalculators from "@/components/hr/compliance/LaborCalculators";

export function HrComplianceFrame() {
  return (
    <section 
      id="hr-compliance" 
      className="w-full shrink-0"
    >
      <main className="w-full max-w-7xl mx-auto p-4 md:p-8 space-y-6">
        <EducationComplianceWidget />
        <SeverancePanel />
        <LaborCalculators />
        <div className="h-[200px] shrink-0 w-full" />
      </main>
    </section>
  );
}
