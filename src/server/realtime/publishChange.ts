export interface ChangeSignal {
  topic: string;
  companyId: string;
  branchId?: string | null;
  entity: string;
  id: string;
  action: 'INSERT' | 'UPDATE' | 'DELETE';
  payload?: Record<string, unknown>;
}
