export type PlanType = 'FREE' | 'COMPANY_5' | 'COMPANY_10' | 'COMPANY_15' | 'COMPANY_UNLIMITED' | string;

export const getPlanLimits = (planType?: PlanType | null) => {
  // Default to FREE if undefined
  const type = planType || 'FREE';

  if (type === 'COMPANY_15' || type === 'COMPANY_UNLIMITED') {
    return {
      maxLists: 25,
      canUseExcel: true,
      canUseScanner: true,
      canUseOrders: true,
      planName: '프리미엄'
    };
  }

  if (type === 'COMPANY_10') {
    return {
      maxLists: 10,
      canUseExcel: true,
      canUseScanner: true,
      canUseOrders: false,
      planName: '프로'
    };
  }

  if (type === 'COMPANY_5') {
    return {
      maxLists: 3,
      canUseExcel: true, // Basic allows Excel Upload based on recent PR, but not download maybe? Actually let's allow Excel for Basic as per our UI table.
      canUseScanner: false,
      canUseOrders: false,
      planName: '베이직'
    };
  }

  // FREE
  return {
    maxLists: 1,
    canUseExcel: false,
    canUseScanner: false,
    canUseOrders: false,
    planName: '프리(무료)'
  };
};
