export type HelpdeskCategory =
  | 'IT_EQUIPMENT'
  | 'SOFTWARE'
  | 'FACILITY'
  | 'HR'
  | 'GENERAL';

export type HelpdeskPriority = 'LOW' | 'NORMAL' | 'HIGH' | 'URGENT';

export type HelpdeskStatus =
  | 'OPEN'
  | 'ASSIGNED'
  | 'IN_PROGRESS'
  | 'RESOLVED'
  | 'CLOSED'
  | 'REOPENED'
  | 'CANCELLED';

export type SlaStatus = 'MET' | 'ON_TRACK' | 'APPROACHING' | 'BREACHED';

export interface HelpdeskRequester {
  uid: string;
  name: string;
  email?: string;
  department?: string;
  branch_uid?: string;
}

export interface HelpdeskAssignee {
  uid: string;
  name: string;
  email?: string;
  department?: string;
}

export interface HelpdeskComment {
  id: string;
  author_uid: string;
  author_name: string;
  content: string;
  created_at: string;
  is_internal?: boolean;
}

export interface HelpdeskHistoryItem {
  at: string;
  action: string;
  by: string;
  note?: string;
}

export interface HelpdeskCostItem {
  description: string;
  amount: number;
  account_code?: string;
}

export interface HelpdeskSatisfaction {
  rating: number; // 1 ~ 5
  feedback?: string;
  submitted_at: string;
}

export interface InternalTicket {
  id: string;
  ticket_no: string;
  category: HelpdeskCategory;
  priority: HelpdeskPriority;
  status: HelpdeskStatus;
  title: string;
  content: string;
  requester: HelpdeskRequester;
  assignee?: HelpdeskAssignee;
  sla_due: string;
  comments: HelpdeskComment[];
  history: HelpdeskHistoryItem[];
  cost_items?: HelpdeskCostItem[];
  total_cost?: number;
  satisfaction?: HelpdeskSatisfaction;
  branch_uid?: string;
  created_at: string;
  updated_at: string;
  resolved_at?: string;
  closed_at?: string;
  invoice_ref?: string;
}

export interface HelpdeskFaq {
  id: string;
  category: HelpdeskCategory;
  question: string;
  answer: string;
  order: number;
}

export interface CreateTicketInput {
  category: HelpdeskCategory;
  priority: HelpdeskPriority;
  title: string;
  content: string;
  branch_uid?: string;
}

export interface AssignTicketInput {
  assignee_uid: string;
  assignee_name: string;
  assignee_email?: string;
  assignee_department?: string;
  note?: string;
}

export interface CloseTicketInput {
  satisfaction?: {
    rating: number;
    feedback?: string;
  };
  cost_items?: HelpdeskCostItem[];
  billing_date?: string;
  note?: string;
}

export interface TicketListOptions {
  status?: HelpdeskStatus | 'ALL';
  category?: HelpdeskCategory | 'ALL';
  priority?: HelpdeskPriority | 'ALL';
  branch_uid?: string;
  search?: string;
  limit?: number;
}

export interface TicketStats {
  total: number;
  open: number;
  assigned: number;
  in_progress: number;
  resolved: number;
  closed: number;
  breached: number;
}
