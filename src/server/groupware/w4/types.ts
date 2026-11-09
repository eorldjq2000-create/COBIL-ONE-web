export interface CalendarParticipantInput {
  member_id: string;
  response?: 'NEEDS_ACTION' | 'ACCEPTED' | 'DECLINED' | 'TENTATIVE';
}

export interface MeetingActInput {
  action: 'START' | 'FINALIZE';
  minutes?: string | null;
}

export interface MessageReadInput {
  message_id?: string;
}

export interface TaskActInput {
  action: 'START' | 'COMPLETE' | 'CANCEL' | 'REASSIGN';
  assignee_id?: string | null;
}

export interface ProjectActInput {
  action: 'ACTIVATE' | 'HOLD' | 'RESUME' | 'COMPLETE' | 'CANCEL' | 'ADD_MEMBER' | 'REMOVE_MEMBER';
  member_id?: string;
  valid_from?: string;
  valid_to?: string | null;
}

export interface TimesheetActInput {
  action: 'SUBMIT' | 'APPROVE' | 'REJECT' | 'ADJUST';
  minutes?: number;
  reason?: string;
}

export interface DocumentVersionInput {
  file_object_id: string;
  change_summary?: string | null;
  expected_version?: number;
}

export interface RentalContractActInput {
  action: 'ACTIVATE' | 'SUSPEND' | 'RESUME' | 'TERMINATE' | 'RETURN';
  reason?: string;
}

export interface RentalContractBillInput {
  billing_date: string;
  amount_krw?: number;
  idempotency_key: string;
}

export interface RentalContractDepositInput {
  event_type: 'RECEIPT' | 'RETURN' | 'FORFEIT';
  amount_krw: number;
  event_date: string;
  journal_entry_id?: string;
}

export interface HelpdeskActInput {
  action: 'ASSIGN' | 'REASSIGN' | 'START' | 'RESOLVE' | 'CLOSE' | 'REOPEN' | 'COMMENT';
  assignee_id?: string;
  comment?: string;
  is_internal?: boolean;
}

export interface NotificationReadInput {
  action_url?: string;
}

export interface AssetsOverviewResult {
  assets: {
    total: number;
    available: number;
    rented: number;
  };
  contracts: {
    total: number;
    active: number;
    draft: number;
  };
  monthlyRevenueKrw: number;
}
