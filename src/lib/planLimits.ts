export type PlanType = 'FREE' | 'COMPANY_5' | 'COMPANY_10' | 'COMPANY_15' | 'COMPANY_UNLIMITED' | 'CUSTOM_MODULES' | string;

export const getPlanLimits = (userDataOrPlanType?: any | null) => {
  // Handle both string (legacy) and object (AppUser or CompanyData) inputs
  let type = 'FREE';
  let activeModulesCount = 0;
  let extraStaffSlots = 0;

  if (typeof userDataOrPlanType === 'string') {
    type = userDataOrPlanType;
  } else if (userDataOrPlanType && typeof userDataOrPlanType === 'object') {
    type = userDataOrPlanType.planType || 'FREE';
    
    // Extract active modules count
    if (userDataOrPlanType.activeModules) {
      activeModulesCount = Object.values(userDataOrPlanType.activeModules).filter(
        (m: any) => m.status === 'ACTIVE'
      ).length;
    }
    
    // Extract extra staff slots
    if (userDataOrPlanType.extraStaffSlots && typeof userDataOrPlanType.extraStaffSlots === 'number') {
      extraStaffSlots = userDataOrPlanType.extraStaffSlots;
    }
  }

  // 14일 엔터프라이즈 무료 체험 (TRIAL) 또는 PRO_BUSINESS 인 경우 전 기능 100% 제공
  const trialEndsAt = userDataOrPlanType?.trial_ends_at || userDataOrPlanType?.trialEndsAt;
  const isTrialActive = trialEndsAt ? new Date(trialEndsAt).getTime() > Date.now() : false;

  if (type === 'TRIAL' || type === 'PRO_BUSINESS' || isTrialActive || userDataOrPlanType?.subscriptionStatus === 'TRIAL') {
    return {
      maxLists: 50,
      maxStaff: 50,
      canUseExcel: true,
      canUseScanner: true,
      canUseOrders: true,
      canUseMeetings: true,
      canUseClients: true,
      maxAiSummariesPerMonth: Infinity,
      hasDetailedAccessControl: true,
      hasAdvancedAnalytics: true,
      canUseMultiBranch: true,
      planName: '14일 무료 체험 (엔터프라이즈)'
    };
  }
  if (type === 'COMPANY_15' || type === 'COMPANY_UNLIMITED') {
    return {
      maxLists: 25,
      maxStaff: type === 'COMPANY_UNLIMITED' ? 9999 : 15,
      canUseExcel: true,
      canUseScanner: true,
      canUseOrders: true,
      canUseMeetings: true,
      canUseClients: true,
      maxAiSummariesPerMonth: Infinity,
      hasDetailedAccessControl: true,
      hasAdvancedAnalytics: true,
      canUseMultiBranch: true,
      planName: '프리미엄'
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

  // 2. 신규 모듈형 요금제 (맞춤형 모듈 플랜)
  if (type === 'CUSTOM_MODULES') {
    // 동적 인원 계산 공식: 5(기본) + (활성 모듈 * 5) + 추가 인원 슬롯
    const calculatedMaxStaff = 5 + (activeModulesCount * 5) + extraStaffSlots;
    
    return {
      maxLists: 25,
      maxStaff: calculatedMaxStaff,
      canUseExcel: true,
      canUseScanner: true,
      canUseOrders: true,
      canUseMeetings: true,
      canUseClients: true,
      maxAiSummariesPerMonth: 10,
      hasDetailedAccessControl: true,
      hasAdvancedAnalytics: true,
      canUseMultiBranch: true,
      planName: '맞춤형 모듈 플랜'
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
