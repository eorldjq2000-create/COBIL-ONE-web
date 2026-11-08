import type { PoolClient } from 'pg';
import { HttpError } from '@/server/http/errors';
import { checkAnalyticsAuthz } from '../authz';
import { EXCLUDED_SALES_ORDER_STATUSES } from '../status';
import { getBiAnalytics } from './bi';
import type { BiDimension, BiMetric } from './schemas';

export function sanitizeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return '""';
  let str = String(value);

  // CSV 수식 삽입(Formula Injection) 방어
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }

  // 따옴표 이스케이프 및 감싸기
  return `"${str.replace(/"/g, '""')}"`;
}

export async function exportAnalyticsCsv(
  client: PoolClient,
  companyId: string,
  memberId: string,
  userBranchId: string | null | undefined,
  params: {
    target: 'sales' | 'production' | 'bi' | 'kpi' | 'expenses';
    start_date?: string;
    end_date?: string;
    branch_id?: string;
    dimension?: BiDimension;
    metric?: BiMetric;
  }
): Promise<{ filename: string; csv: string; rowCount: number }> {
  const authz = await checkAnalyticsAuthz(client, companyId, memberId, userBranchId);
  const effectiveBranchId = authz.isBranchUser ? userBranchId : params.branch_id || null;

  if (params.target === 'expenses' && authz.expensesHidden) {
    throw new HttpError(403, 'FORBIDDEN', '지출 내역 내보내기 권한이 없습니다');
  }
  if (params.target === 'sales' && authz.salesHidden) {
    throw new HttpError(403, 'FORBIDDEN', '영업 내역 내보내기 권한이 없습니다');
  }

  const timestamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');

  if (params.target === 'bi') {
    const biData = await getBiAnalytics(client, companyId, memberId, userBranchId, {
      dimension: params.dimension || 'date',
      metric: params.metric || 'sales_amount',
      start_date: params.start_date,
      end_date: params.end_date,
      branch_id: params.branch_id,
      limit: 1000,
    });
    const headers = ['구분코드', '항목명', '지표값', '건수'];
    const rows = biData.rows.map((r) => [
      sanitizeCsvCell(r.dimension_value),
      sanitizeCsvCell(r.label),
      sanitizeCsvCell(r.metric_value),
      sanitizeCsvCell(r.count),
    ].join(','));
    const csvContent = [headers.map(sanitizeCsvCell).join(','), ...rows].join('\r\n');
    return {
      filename: `bi_export_${timestamp}.csv`,
      csv: csvContent,
      rowCount: biData.rows.length,
    };
  }

  // 기본 sales 내보내기
  const limit = 5000;
  const whereParts = [
    'so.company_id = $1',
    'so.cancelled_at IS NULL',
    'NOT (so.status = ANY($2::text[]))',
  ];
  const qParams: any[] = [companyId, EXCLUDED_SALES_ORDER_STATUSES];
  let pIdx = 3;

  if (effectiveBranchId) {
    whereParts.push(`so.branch_id = $${pIdx}`);
    qParams.push(effectiveBranchId);
    pIdx++;
  }

  const res = await client.query(
    `SELECT
       so.document_no,
       to_char(so.created_at AT TIME ZONE 'Asia/Seoul', 'YYYY-MM-DD HH24:MI:SS') AS order_time,
       coalesce(p.legal_name, p.trade_name, '미등록') AS party_name,
       so.total_amount_krw,
       so.status
     FROM app.sales_order so
     LEFT JOIN app.party p ON p.id = so.party_id
     WHERE ${whereParts.join(' AND ')}
     ORDER BY so.created_at DESC
     LIMIT ${limit}`,
    qParams
  );

  const headers = ['수주번호', '일시(KST)', '거래처', '금액(원)', '상태'];
  const lines = res.rows.map((r) => [
    sanitizeCsvCell(r.document_no),
    sanitizeCsvCell(r.order_time),
    sanitizeCsvCell(r.party_name),
    sanitizeCsvCell(r.total_amount_krw),
    sanitizeCsvCell(r.status),
  ].join(','));

  const csv = [headers.map(sanitizeCsvCell).join(','), ...lines].join('\r\n');
  return {
    filename: `sales_export_${timestamp}.csv`,
    csv,
    rowCount: res.rows.length,
  };
}
