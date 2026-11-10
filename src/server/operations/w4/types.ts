export const ALLOWED_SETTING_KEYS = [
  'allow_negative_stock',
  'fiscal_year_start_month',
  'default_currency',
  'vat_rate_percent',
  'session_timeout_minutes',
  'mfa_enforced',
  'approval_policy',
] as const;

export type AllowedSettingKey = (typeof ALLOWED_SETTING_KEYS)[number];

export interface SettingEntry {
  id?: string;
  setting_key: AllowedSettingKey;
  value: unknown;
  effective_from: string;
  effective_to: string | null;
}

export interface AuditQueryOptions {
  actorId?: string;
  resourceType?: string;
  action?: string;
  from?: string;
  to?: string;
  limit?: number;
  offset?: number;
  branchId?: string;
  q?: string;
}

export interface AccessLogQueryOptions {
  actorId?: string;
  resourceType?: string;
  accessType?: string;
  from?: string;
  to?: string;
  limit?: number;
  offset?: number;
}

export interface ComplianceSummaryReport {
  company_id: string;
  generated_at: string;
  retention_policies: {
    total_active: number;
    classes: string[];
  };
  legal_holds: {
    total_active: number;
  };
  destruction_jobs: {
    total: number;
    requested: number;
    approved: number;
    executing: number;
    completed: number;
    failed: number;
    blocked: number;
  };
  privacy_requests: {
    total: number;
    received: number;
    in_progress: number;
    completed: number;
    overdue: number;
  };
  backups: {
    latest_run_id: string | null;
    latest_status: string | null;
    latest_completed_at: string | null;
  };
  restore_drills: {
    latest_drill_id: string | null;
    latest_status: string | null;
    latest_drilled_at: string | null;
  };
}
