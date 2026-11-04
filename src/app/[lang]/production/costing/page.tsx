'use client';

import React, { useState } from 'react';
import { CostingHeader, CostingTab } from '@/components/costing/CostingHeader';
import { CostSettingsTab } from '@/components/costing/CostSettingsTab';
import { StandardCostTab } from '@/components/costing/StandardCostTab';
import { MonthlyActualTab } from '@/components/costing/MonthlyActualTab';

export default function ProductionCostingPage() {
  const [activeTab, setActiveTab] = useState<CostingTab>('standard');

  return (
    <div className="container mx-auto p-4 md:p-6 max-w-7xl">
      <CostingHeader activeTab={activeTab} onTabChange={setActiveTab} />

      <main className="mt-4">
        {activeTab === 'settings' && <CostSettingsTab />}
        {activeTab === 'standard' && <StandardCostTab />}
        {activeTab === 'actual' && <MonthlyActualTab />}
      </main>
    </div>
  );
}
