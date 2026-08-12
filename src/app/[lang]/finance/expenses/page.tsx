"use client";

import React from 'react';
import SubscriptionGuard from "@/components/SubscriptionGuard";
import ExpenseCalendarTab from "@/components/finance/ExpenseCalendarTab";

export default function ExpensesPage() {
  return (
    <SubscriptionGuard moduleId="finance">
      <div className="p-8 max-w-7xl mx-auto space-y-6">
        <ExpenseCalendarTab />
      </div>
    </SubscriptionGuard>
  );
}
