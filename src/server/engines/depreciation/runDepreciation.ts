import type { PoolClient } from 'pg';
import { HttpError } from '@/server/http/errors';
import { calculateSchedule } from './calc';
import {
  CalculationError,
  type CalculationAsset,
  type CalculationEvent,
  type DepreciationMethod,
  type FrozenAmount,
  type ScheduleRow,
} from './calcTypes';

export interface RunDepreciationOptions {
  fixed_asset_id: string;
}

export interface RunDepreciationSummary {
  fixed_asset_id: string;
  asset_no: string;
  method: string;
  total_schedules: number;
  frozen_count: number;
  written_rows: number;
  schedules: Array<{
    month: string;
    posting_date: string;
    amount_krw: string;
    book_value_after_krw: string;
  }>;
}

function toDateString(val: unknown): string {
  if (val instanceof Date) {
    const y = val.getFullYear();
    const m = String(val.getMonth() + 1).padStart(2, '0');
    const d = String(val.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  return String(val).slice(0, 10);
}

export async function runDepreciation(
  client: PoolClient,
  companyId: string,
  options: RunDepreciationOptions
): Promise<RunDepreciationSummary> {
  const assetRes = await client.query(
    `SELECT id, company_id, branch_id, tax_unit_id, asset_no, name,
            to_char(acquired_on, 'YYYY-MM-DD') AS acquired_on,
            acquisition_cost_krw, useful_life_months,
            residual_value_krw, status, depreciation_method
     FROM app.fixed_asset
     WHERE id = $1 AND company_id = $2
     FOR UPDATE`,
    [options.fixed_asset_id, companyId]
  );

  if (assetRes.rows.length === 0) {
    throw new HttpError(404, 'NOT_FOUND', '고정자산을 찾을 수 없습니다');
  }

  const asset = assetRes.rows[0];
  if (asset.status === 'DISPOSED') {
    throw new HttpError(409, 'CONFLICT', '이미 처분된 고정자산입니다');
  }
  if (asset.status !== 'ACTIVE') {
    throw new HttpError(409, 'CONFLICT', '활성 상태의 고정자산만 감가상각을 실행할 수 있습니다');
  }

  const existingRes = await client.query(
    `SELECT id, to_char(posting_date, 'YYYY-MM-DD') AS posting_date,
            amount_krw, book_value_after_krw, status, journal_entry_id
     FROM app.depreciation_schedule
     WHERE fixed_asset_id = $1 AND company_id = $2
     ORDER BY posting_date ASC
     FOR UPDATE`,
    [asset.id, companyId]
  );
  const existingRows = existingRes.rows;

  const allPosted =
    existingRows.length >= Number(asset.useful_life_months) &&
    existingRows.every((r) => r.status === 'POSTED' || r.journal_entry_id !== null);
  if (allPosted) {
    throw new HttpError(409, 'CONFLICT', '모든 감가상각 일정이 이미 전표에 게시되었습니다');
  }

  const frozen: FrozenAmount[] = existingRows
    .filter((r) => r.status === 'POSTED' || r.journal_entry_id !== null)
    .map((r) => ({
      month: r.posting_date.slice(0, 7),
      amount: BigInt(r.amount_krw),
    }));

  const eventsRes = await client.query(
    `SELECT event_type, to_char(event_date, 'YYYY-MM-DD') AS event_date, amount_krw
     FROM app.asset_event
     WHERE fixed_asset_id = $1 AND company_id = $2
     ORDER BY event_date ASC`,
    [asset.id, companyId]
  );
  const events: CalculationEvent[] = eventsRes.rows.map((e) => ({
    type: e.event_type,
    date: e.event_date,
    amount: e.amount_krw !== null && e.amount_krw !== undefined ? BigInt(e.amount_krw) : null,
  }));

  const calcAsset: CalculationAsset = {
    cost: BigInt(asset.acquisition_cost_krw),
    residual: BigInt(asset.residual_value_krw),
    lifeMonths: Number(asset.useful_life_months),
    method: asset.depreciation_method as DepreciationMethod,
    acquiredOn: toDateString(asset.acquired_on),
  };

  let rows: ScheduleRow[];
  try {
    rows = calculateSchedule(calcAsset, events, frozen);
  } catch (err: unknown) {
    if (err instanceof CalculationError) {
      throw new HttpError(400, 'INVALID_DEPRECIATION_INPUT', '감가상각 계산 입력이 유효하지 않습니다');
    }
    throw err;
  }

  const lockedRes = await client.query(
    `SELECT to_char(lock_year_month, 'YYYY-MM') AS locked_ym
     FROM app.module_closing_lock
     WHERE company_id = $1 AND module_type = 'ACCOUNTING' AND is_locked = true`,
    [companyId]
  );
  const lockedSet = new Set(lockedRes.rows.map((r: { locked_ym: string }) => r.locked_ym));

  const frozenMonths = new Set(frozen.map((f) => f.month));
  for (const row of rows) {
    if (!frozenMonths.has(row.month) && lockedSet.has(row.month)) {
      throw new HttpError(409, 'CONFLICT', '회계 마감된 기간의 감가상각 일정은 수정할 수 없습니다');
    }
  }

  let writtenCount = 0;
  for (const row of rows) {
    if (frozenMonths.has(row.month)) continue;
    await client.query(
      `INSERT INTO app.depreciation_schedule (
        id, company_id, branch_id, tax_unit_id, fixed_asset_id,
        posting_date, amount_krw, book_value_after_krw, status
      ) VALUES (
        app.uuidv7(), $1, $2, $3, $4, $5, $6, $7, 'PLANNED'
      )
      ON CONFLICT (company_id, fixed_asset_id, posting_date)
      DO UPDATE SET
        amount_krw = EXCLUDED.amount_krw,
        book_value_after_krw = EXCLUDED.book_value_after_krw,
        updated_at = clock_timestamp()
      WHERE app.depreciation_schedule.status != 'POSTED'
        AND app.depreciation_schedule.journal_entry_id IS NULL`,
      [
        companyId,
        asset.branch_id,
        asset.tax_unit_id,
        asset.id,
        row.postingDate,
        row.amount.toString(),
        row.bookValueAfter.toString(),
      ]
    );
    writtenCount++;
  }

  return {
    fixed_asset_id: asset.id,
    asset_no: asset.asset_no,
    method: asset.depreciation_method,
    total_schedules: rows.length,
    frozen_count: frozen.length,
    written_rows: writtenCount,
    schedules: rows.map((r) => ({
      month: r.month,
      posting_date: r.postingDate,
      amount_krw: r.amount.toString(),
      book_value_after_krw: r.bookValueAfter.toString(),
    })),
  };
}
