export interface MboEvaluation {
  id: string;
  period_id: string;
  period_name: string;
  employee_uid: string;
  employee_name: string;
  dept_id: string;
  dept_name: string;
  branch: string;
  head_uid: string | null;
  executive_uid: string | null;
  status: "SELF_PENDING" | "MANAGER_PENDING" | "EXECUTIVE_PENDING" | "COMPLETED";
  self_score: number | null;
  self_comment: string | null;
  self_submitted_at: string | null;
  manager_score: number | null;
  manager_comment: string | null;
  manager_submitted_at: string | null;
  manager_actual_uid: string | null;
  executive_score: number | null;
  executive_comment: string | null;
  executive_submitted_at: string | null;
  executive_actual_uid: string | null;
  weighted_total_score: number | null;
  grade: "S" | "A" | "B" | "C" | "D" | null;
  created_at: string;
}
