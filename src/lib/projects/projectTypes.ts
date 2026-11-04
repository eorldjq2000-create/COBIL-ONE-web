export type ProjectStatus =
  | 'PLANNING'
  | 'IN_PROGRESS'
  | 'ON_HOLD'
  | 'COMPLETED'
  | 'CANCELLED';

export interface ProjectMilestone {
  id: string;
  name: string;
  target_date: string;
  completed: boolean;
  completed_at?: string | null;
}

export interface ProjectHistoryEntry {
  timestamp: string;
  operator_uid: string;
  action: string;
  from_status?: ProjectStatus;
  to_status?: ProjectStatus;
  note?: string;
}

export interface Project {
  id: string;
  project_code: string;
  project_name: string;
  client_id: string;
  client_name: string;
  start: string;
  end: string;
  budget: number;
  order_ids: string[];
  milestones: ProjectMilestone[];
  status: ProjectStatus;
  branch_uid: string;
  created_by: string;
  created_at: string;
  updated_at: string;
  history: ProjectHistoryEntry[];
}

export interface ProjectProfitability {
  budget: number;
  revenue: number;
  labor_cost: number;
  direct_cost: number;
  total_cost: number;
  profit: number;
  margin_rate: number;
  budget_execution_rate: number;
}

export interface ProjectDeadlineStatus {
  is_overdue: boolean;
  days_remaining: number;
  alert_level: 'NONE' | 'UPCOMING' | 'URGENT' | 'OVERDUE';
  overdue_milestones_count: number;
  upcoming_milestones_count: number;
}
