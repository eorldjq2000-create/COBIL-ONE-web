import React from 'react';
import SubscriptionGuard from "@/components/SubscriptionGuard";
import ShiftsContent from "./components/ShiftsContent";

export type { ShiftType, ShiftDefinition } from './types';
export { SHIFT_TYPES } from './types';

export default function ShiftManagementPage() {
  return (
    <SubscriptionGuard moduleId="production">
      <ShiftsContent />
    </SubscriptionGuard>
  );
}
