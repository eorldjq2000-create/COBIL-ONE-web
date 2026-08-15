"use client";

import React from "react";
import EducationComplianceWidget from "@/components/hr/EducationComplianceWidget";

export function HrComplianceFrame() {
  return (
    <section 
      id="hr-compliance" 
      className="w-full h-[100dvh] shrink-0 overflow-hidden"
      style={{ scrollSnapAlign: "start", scrollSnapStop: "always" }}
    >
      <main className="w-full h-full overflow-y-auto custom-scrollbar p-4 md:p-8">
        <EducationComplianceWidget />
        <div className="h-[200px] shrink-0 w-full" />
      </main>
    </section>
  );
}
