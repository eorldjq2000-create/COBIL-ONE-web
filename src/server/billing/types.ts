import type { CompanyProfile } from '@/lib/v2/profile';

export interface RightsDTO {
  companyId: string;
  memberId: string;
  subscription: CompanyProfile['subscription'];
  seatAssigned: boolean;
  modules: Record<
    string,
    {
      status: 'ACTIVE' | 'EXPIRED' | 'INACTIVE' | 'TRIAL';
      expiresAt: string | null;
    }
  >;
  maxStaff: number | null;
  maxLists: number | null;
  aiTokenBalance: number;
}

export interface QuoteInput {
  planVersionId: string;
  seats: number;
  startsOn: string;
  endsOn: string;
}

export interface QuoteOutput {
  companyId: string;
  planVersionId: string;
  seats: number;
  startsOn: string;
  endsOn: string;
  currency: 'KRW';
  amountKrw: string;
  taxAmountKrw: string;
  totalKrw: string;
}

export interface AssignSeatInput {
  subscriptionId: string;
  memberId: string;
}

export interface ReleaseSeatInput {
  seatAssignmentId: string;
}

export interface SeatAssignmentRecord {
  id: string;
  subscriptionId: string;
  memberId: string;
  assignedAt: string;
  releasedAt: string | null;
  status: 'ACTIVE' | 'RELEASED';
}

export interface BootstrapBillingInput {
  companyId: string;
  planVersionId?: string;
  memberId?: string;
}

export interface BootstrapBillingOutput {
  billingAccountId: string;
  subscriptionId: string | null;
}
