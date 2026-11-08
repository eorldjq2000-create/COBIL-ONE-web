export interface PartyRow { id: string; legal_name: string; trade_name: string | null }
export interface ProjectRow {
  id: string; project_code: string; name: string; party_id: string | null; starts_on: string;
  ends_on: string | null; status: string; created_at: string; row_version: number;
}
export interface ProjectInput {
  project_code: string; name: string; party_id: string | null; starts_on: string; ends_on: string | null;
}
export interface ProjectTaskRow {
  id: string; project_id: string; parent_id: string | null; title: string;
  assignee_id: string | null; due_date: string | null; planned_minutes: number | null; status: string;
}
export const projectTransitions: Record<string, string[]> = {
  PLANNED: ['ACTIVE'], ACTIVE: ['ON_HOLD'], ON_HOLD: ['COMPLETED', 'CANCELLED'],
};
