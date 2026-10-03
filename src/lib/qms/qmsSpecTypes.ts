export type QmsInspectionType = 'INCOMING' | 'IN_PROCESS' | 'FINAL_OUTGOING';
export type QmsAqlLevel = 'I' | 'II' | 'III';
export type QmsAqlValue = 1.0 | 2.5 | 4.0;
export type QmsItemMeasurementType = 'NUMERIC' | 'PASS_FAIL';

export interface QmsSpecItem {
  item_no: number;
  name: string;
  method?: string;
  unit?: string | null;
  type: QmsItemMeasurementType;
  lower?: number | null;
  upper?: number | null;
  target?: number | null;
  critical: boolean;
}

export interface QmsSpec {
  id?: string;
  item_key: string;
  match_keys: string[];
  item_name: string;
  inspection_type: QmsInspectionType;
  version: number;
  active: boolean;
  supersedes?: string | null;
  superseded_by?: string | null;
  aql_level: QmsAqlLevel;
  aql_value: QmsAqlValue;
  items: QmsSpecItem[];
  change_note?: string;
  created_by: string;
  created_by_name: string;
  created_at: string;
  deactivated_by?: string;
  deactivated_at?: string;
}

export interface QmsItemSummary {
  item_no: number;
  name: string;
  unit?: string | null;
  lower?: number | null;
  upper?: number | null;
  n: number;
  ng: number;
  min?: number | null;
  max?: number | null;
  mean?: number | null;
  judgment: 'PASS' | 'FAIL';
}

export interface QmsJudgeResult {
  defect_count: number;
  item_summary: QmsItemSummary[];
  judgment: 'PASS' | 'FAIL';
  effective_judgment: 'PASS' | 'FAIL';
  status: 'COMPLETED' | 'NCR_TRIGGERED';
  recommended_sample_size: number;
  accept_number: number;
  reject_number: number;
  code_letter: string;
}
