export interface ModuleConfig {
  status?: string;
  [key: string]: unknown;
}

export interface SubscriptionTargetData {
  id?: string;
  uid?: string;
  company_code?: string;
  company_name?: string;
  user_name?: string;
  email?: string;
  subscriptionStatus?: string | null;
  maxUsers?: number;
  maxStaff?: number;
  staffLimit?: number;
  serviceCredits?: number;
  activeModules?: Record<string, ModuleConfig | boolean>;
  subscription_end_date?: { seconds?: number; toDate?: () => Date } | Date | string | null;
}

export interface SubscriptionAdjustModalProps {
  isOpen: boolean;
  onClose: () => void;
  targetData: SubscriptionTargetData | null;
  targetType: 'company' | 'user';
  onSuccess?: () => void;
}

export const MODULES = [
  { id: 'core', name: '기본 (창고·재고·거래처·캘린더·사내톡)' },
  { id: 'scm', name: '스마트 SCM & 물류' },
  { id: 'finance', name: '스마트 회계 & 세무' },
  { id: 'sales', name: '영업 & 구매 사이클' },
  { id: 'production', name: '생산 & 다단계 BOM' },
  { id: 'hr', name: '인사 & 급여 관리' },
  { id: 'approval', name: '전자결재 & 통제' },
  { id: 'qms', name: '품질 관리 (QMS)' },
];

export function resolveInitialSubscriptionStatus(currentStatus?: string | null): string {
  return currentStatus === 'ACTIVE' ? 'ACTIVE' : 
    currentStatus === 'TRIAL' ? 'TRIAL' : 
    (currentStatus === 'CANCELED' || currentStatus === 'CANCELLED') ? 'CANCELED' : 'EXPIRED';
}
