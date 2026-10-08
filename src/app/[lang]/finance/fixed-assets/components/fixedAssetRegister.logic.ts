import { CreateFixedAssetSchema, type CreateFixedAssetInput } from '@/lib/finance/fixedAssets/fixedAsset.schema';
import { nextMonth } from '@/lib/finance/fixedAssets/schedule';

export interface FixedAssetItem {
  id: string;
  asset_no?: string;
  name: string;
  category?: string;
  asset_account_code?: string;
  acquired_at: string;
  dep_start_month?: string;
  cost: number;
  residual_value: number;
  useful_life_years: number;
  method: 'STRAIGHT_LINE' | 'DECLINING_BALANCE';
  opening_accumulated?: number;
  accumulated_depreciation?: number;
  book_value?: number;
  year_start_book_value?: number;
  last_dep_month?: string | null;
  status: 'ACTIVE' | 'FULLY_DEPRECIATED' | 'DISPOSED';
  department_id?: string | null;
  acquisition_journal_id?: string | null;
  memo?: string | null;
  disposed_at?: string | null;
  disposal_proceeds?: number | null;
  disposal_journal_id?: string | null;
  is_deleted?: boolean;
  branch_uid?: string;
  created_at?: string;
  created_by?: string;
  updated_at?: string;
}

export interface AssetSummary {
  totalCost: number;
  totalAccumulated: number;
  totalBookValue: number;
  activeCount: number;
  disposedCount: number;
  totalCount: number;
}

export interface AssetFilterOptions {
  status?: string;
  q?: string;
}

export interface FormValidationResult {
  success: boolean;
  errors: Record<string, string>;
  data?: CreateFixedAssetInput;
}

export function summarize(assets: FixedAssetItem[]): AssetSummary {
  let totalCost = 0;
  let totalAccumulated = 0;
  let totalBookValue = 0;
  let activeCount = 0;
  let disposedCount = 0;

  for (const item of assets) {
    if (item.is_deleted) continue;
    totalCost += item.cost || 0;
    totalAccumulated += item.accumulated_depreciation || 0;
    totalBookValue += item.book_value || 0;

    if (item.status === 'DISPOSED') {
      disposedCount++;
    } else {
      activeCount++;
    }
  }

  return {
    totalCost,
    totalAccumulated,
    totalBookValue,
    activeCount,
    disposedCount,
    totalCount: activeCount + disposedCount,
  };
}

export function filterAssets(assets: FixedAssetItem[], filters: AssetFilterOptions): FixedAssetItem[] {
  const query = (filters.q || '').trim().toLowerCase();
  const statusFilter = filters.status && filters.status !== 'ALL' ? filters.status : null;

  return assets.filter((item) => {
    if (item.is_deleted) return false;

    if (statusFilter && item.status !== statusFilter) {
      return false;
    }

    if (query) {
      const noMatch = (item.asset_no || '').toLowerCase().includes(query);
      const nameMatch = (item.name || '').toLowerCase().includes(query);
      const catMatch = (item.category || '').toLowerCase().includes(query);
      const memoMatch = (item.memo || '').toLowerCase().includes(query);
      if (!noMatch && !nameMatch && !catMatch && !memoMatch) {
        return false;
      }
    }

    return true;
  });
}

export function validateForm(form: unknown): FormValidationResult {
  const result = CreateFixedAssetSchema.safeParse(form);
  if (result.success) {
    return { success: true, errors: {}, data: result.data };
  }

  const errors: Record<string, string> = {};
  for (const issue of result.error.issues) {
    const key = String(issue.path[0] || 'form');
    if (!errors[key]) {
      errors[key] = issue.message;
    }
  }
  return { success: false, errors };
}

export function nextRunMonth(assets: FixedAssetItem[], nowYm: string): string | null {
  const candidates: string[] = [];

  for (const item of assets) {
    if (item.is_deleted || item.status !== 'ACTIVE') continue;
    const nextM = item.last_dep_month
      ? nextMonth(item.last_dep_month)
      : (item.dep_start_month || item.acquired_at?.slice(0, 7));
    if (nextM) {
      candidates.push(nextM);
    }
  }

  if (candidates.length === 0) return null;
  candidates.sort();
  const earliest = candidates[0];
  if (earliest > nowYm) return null;
  return earliest;
}

export function canDispose(asset: { status?: string; is_deleted?: boolean } | null | undefined): boolean {
  if (!asset || asset.is_deleted) return false;
  return asset.status === 'ACTIVE' || asset.status === 'FULLY_DEPRECIATED';
}
