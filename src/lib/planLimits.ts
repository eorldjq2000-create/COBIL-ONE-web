export type PlanType = 'FREE' | 'COMPANY_5' | 'COMPANY_10' | 'COMPANY_15' | 'COMPANY_UNLIMITED' | string;

export const getPlanLimits = (planType?: PlanType | null) => {
  // Default to FREE if undefined
  const type = planType || 'FREE';

  if (type === 'COMPANY_15' || type === 'COMPANY_UNLIMITED' || type === 'CUSTOM_MODULES') {
    return {
      maxLists: 25,
      maxStaff: type === 'COMPANY_UNLIMITED' ? 9999 : 15,
      canUseExcel: true,
      canUseScanner: true,
      canUseOrders: true,
      canUseMeetings: true,
      canUseClients: true,
      maxAiSummariesPerMonth: type === 'CUSTOM_MODULES' ? 10 : Infinity,
      hasDetailedAccessControl: true,
      hasAdvancedAnalytics: true,
      canUseMultiBranch: true,
      planName: type === 'CUSTOM_MODULES' ? '맞춤형 모듈 플랜' : '프리미엄'
    };
  }

  if (type === 'COMPANY_10') {
    return {
      maxLists: 10,
      maxStaff: 10,
      canUseExcel: true,
      canUseScanner: true,
      canUseOrders: true,
      canUseMeetings: true,
      canUseClients: true,
      maxAiSummariesPerMonth: 4,
      hasDetailedAccessControl: true,
      hasAdvancedAnalytics: false,
      canUseMultiBranch: true,
      planName: '프로'
    };
  }

  if (type === 'COMPANY_5') {
    return {
      maxLists: 3,
      maxStaff: 5,
      canUseExcel: true,
      canUseScanner: false,
      canUseOrders: false,
      canUseMeetings: false,
      canUseClients: true,
      maxAiSummariesPerMonth: 0,
      hasDetailedAccessControl: false,
      hasAdvancedAnalytics: false,
      canUseMultiBranch: false,
      planName: '베이직'
    };
  }

  // FREE
  return {
    maxLists: 1,
    maxStaff: 1,
    canUseExcel: false,
    canUseScanner: false,
    canUseOrders: false,
    canUseMeetings: false,
    canUseClients: false,
    maxAiSummariesPerMonth: 2,
    hasDetailedAccessControl: false,
    hasAdvancedAnalytics: false,
    canUseMultiBranch: false,
    planName: '프리(무료)'
  };
};
