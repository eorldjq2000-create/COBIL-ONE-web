export type PlanType = 'FREE' | 'COMPANY_5' | 'COMPANY_10' | 'COMPANY_15' | 'COMPANY_UNLIMITED' | string;

export const getPlanLimits = (planType?: PlanType | null) => {
  // Default to FREE if undefined
  const type = planType || 'FREE';

  if (type === 'COMPANY_15' || type === 'COMPANY_UNLIMITED') {
    return {
      maxLists: Infinity,
      maxItemsPerList: Infinity,
      canUseExcel: true,
      canUseScanner: true,
      canUseOrders: true,
      planName: '프리미엄'
    };
  }

  if (type === 'COMPANY_10') {
    return {
      maxLists: Infinity,
      maxItemsPerList: Infinity,
      canUseExcel: true,
      canUseScanner: true,
      canUseOrders: false,
      planName: '프로'
    };
  }

  if (type === 'COMPANY_5') {
    return {
      maxLists: 3,
      maxItemsPerList: 1000,
      canUseExcel: true, // Basic allows Excel Upload based on recent PR, but not download maybe? Actually let's allow Excel for Basic as per our UI table.
      canUseScanner: false,
      canUseOrders: false,
      planName: '베이직'
    };
  }

  // FREE
  return {
    maxLists: 1,
    maxItemsPerList: 100,
    canUseExcel: false,
    canUseScanner: false,
    canUseOrders: false,
    planName: '프리(무료)'
  };
};
