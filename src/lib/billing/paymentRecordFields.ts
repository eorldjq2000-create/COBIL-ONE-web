export interface PaymentRecordFields {
  charge_kind: 'INITIAL' | 'SAME_CONFIG' | 'MID_TERM' | 'RENEWAL';
  period_start?: Date;
  previous_end_date?: Date | null;
  new_end_date?: Date;
  added_modules?: string[];
  seat_changes?: Record<string, { from: number; to: number }>;
}

export function extractPaymentRecordFields(params: {
  isRenewal: boolean;
  isMidTerm: boolean;
  companyData: any;
  selectedModules: Record<string, unknown>;
  extraSeats: Record<string, number>;
  now: Date;
  newEndDate: Date;
}): PaymentRecordFields {
  if (params.isRenewal) {
    return {
      charge_kind: 'RENEWAL',
      period_start: params.now,
      previous_end_date: params.companyData?.subscription_end_date ? (params.companyData.subscription_end_date.toDate?.() || new Date(params.companyData.subscription_end_date)) : null,
      new_end_date: params.newEndDate,
    };
  }
  
  if (params.isMidTerm) {
    const activeMods = params.companyData?.activeModules || {};
    const curSeats = params.companyData?.moduleSeats || {};
    const added_modules: string[] = [];
    const seat_changes: Record<string, { from: number; to: number }> = {};
    
    for (const m of Object.keys(params.selectedModules)) {
      if (params.selectedModules[m]) {
        if (!activeMods[m] || activeMods[m].status !== 'ACTIVE') {
          added_modules.push(m);
        } else {
          const fromSeat = Number(curSeats[m]?.extra || 0);
          const toSeat = Number(params.extraSeats[m] || 0);
          if (fromSeat !== toSeat) {
            seat_changes[m] = { from: fromSeat, to: toSeat };
          }
        }
      }
    }
    
    return {
      charge_kind: 'MID_TERM',
      added_modules,
      seat_changes
    };
  }

  const currentStatus = params.companyData?.subscriptionStatus;
  const currentEndDate = params.companyData?.subscription_end_date ? (params.companyData.subscription_end_date.toDate?.() || new Date(params.companyData.subscription_end_date)) : null;
  const isSameConfig = currentStatus === 'ACTIVE' && currentEndDate && currentEndDate.getTime() > params.now.getTime();

  return {
    charge_kind: isSameConfig ? 'SAME_CONFIG' : 'INITIAL',
    period_start: params.now,
    previous_end_date: currentEndDate,
    new_end_date: params.newEndDate,
  };
}
