import { safeCell } from '@/lib/excel/safeCell';
import { loadExcelJsEngine } from '@/lib/excel/excelEngine';
import { downloadWorkbook } from '@/lib/excel/downloadWorkbook';
import { toKstDateString } from '@/lib/kst';
import { logPiiDownload } from '@/lib/audit/accessBeacon';

export interface InviteResultItem {
  inviteId?: string;
  name: string;
  rank?: string;
  department?: string | null;
  code: string;
  link: string;
  expires_at?: string | null;
}

export interface InviteSeatStatus {
  max: number;
  current: number;
  pending: number;
  adding?: number;
  remaining: number;
}

export type InviteRowResult = InviteErrorRow;

export interface InviteErrorRow {
  row: number;
  ok: boolean;
  data?: {
    name?: string;
    email?: string | null;
    phone?: string | null;
    rank?: string;
    department?: string | null;
    join_date?: string | null;
    employee_id?: string | null;
    branch?: string | null;
  };
  errors?: Array<{ code: string; message: string }>;
}

export const TEMPLATE_HEADERS = [
  '이름',
  '이메일',
  '휴대폰',
  '직급',
  '부서',
  '입사일',
  '사번',
  '지점',
];

export const TEMPLATE_SAMPLE_ROW = [
  '홍길동',
  'gildong@example.com',
  '01012345678',
  '대리',
  '영업부',
  '2024-03-02',
  'A-101',
  '본사',
];

export const RESULT_HEADERS = [
  '이름',
  '직급',
  '부서',
  '초대 코드',
  '가입 링크',
  '만료일',
];

export const ERROR_HEADERS = [
  '행 번호',
  '이름',
  '이메일',
  '휴대폰',
  '직급',
  '부서',
  '입사일',
  '사번',
  '지점',
  '오류 사유',
];

export function toResultRows(
  items: InviteResultItem[],
  origin: string = ''
): Array<Array<unknown>> {
  return items.map((item) => {
    let fullLink = item.link || '';
    if (fullLink && !fullLink.startsWith('http://') && !fullLink.startsWith('https://')) {
      const base = origin.replace(/\/$/, '');
      const path = fullLink.startsWith('/') ? fullLink : `/${fullLink}`;
      fullLink = base ? `${base}${path}` : fullLink;
    }

    const expiryStr = item.expires_at ? item.expires_at.slice(0, 10) : '';

    return [
      safeCell(item.name || ''),
      safeCell(item.rank || '사원'),
      safeCell(item.department || ''),
      safeCell(item.code || ''),
      safeCell(fullLink),
      safeCell(expiryStr),
    ];
  });
}

export function toErrorRows(rows: InviteErrorRow[]): Array<Array<unknown>> {
  return rows
    .filter((r) => !r.ok)
    .map((r) => {
      const errMsgs = (r.errors || []).map((e) => e.message).join('; ');
      return [
        r.row,
        safeCell(r.data?.name || ''),
        safeCell(r.data?.email || ''),
        safeCell(r.data?.phone || ''),
        safeCell(r.data?.rank || ''),
        safeCell(r.data?.department || ''),
        safeCell(r.data?.join_date || ''),
        safeCell(r.data?.employee_id || ''),
        safeCell(r.data?.branch || ''),
        safeCell(errMsgs),
      ];
    });
}

export async function downloadInviteTemplate(): Promise<void> {
  const ExcelJS = await loadExcelJsEngine('excel-invite-template');
  const workbook = new ExcelJS.Workbook();
  const worksheet = workbook.addWorksheet('직원초대양식');

  worksheet.addRow(TEMPLATE_HEADERS);
  worksheet.addRow(TEMPLATE_SAMPLE_ROW);

  await downloadWorkbook(workbook, '직원등록_양식.xlsx');
}

export async function downloadInviteResult(
  items: InviteResultItem[],
  origin?: string
): Promise<void> {
  const effectiveOrigin = origin || (typeof window !== 'undefined' ? window.location.origin : '');
  const ExcelJS = await loadExcelJsEngine('excel-invite-result');
  const workbook = new ExcelJS.Workbook();
  const worksheet = workbook.addWorksheet('초대코드목록');

  worksheet.addRow(RESULT_HEADERS);
  const rows = toResultRows(items, effectiveOrigin);
  for (const row of rows) {
    worksheet.addRow(row);
  }

  const targetUids = items.map((it) => it.inviteId).filter(Boolean).slice(0, 50) as string[];
  if (!(await logPiiDownload('dl.invite-codes', { ids: targetUids, count: items.length }))) return;

  const dateSuffix = toKstDateString().replace(/-/g, '');
  await downloadWorkbook(workbook, `직원초대코드_${dateSuffix}.xlsx`);
}

export async function downloadInviteErrors(rows: InviteErrorRow[]): Promise<void> {
  const ExcelJS = await loadExcelJsEngine('excel-invite-errors');
  const workbook = new ExcelJS.Workbook();
  const worksheet = workbook.addWorksheet('오류목록');

  worksheet.addRow(ERROR_HEADERS);
  const errorRows = toErrorRows(rows);
  for (const row of errorRows) {
    worksheet.addRow(row);
  }

  if (!(await logPiiDownload('dl.invite-errors', { count: rows.length }))) return;

  const dateSuffix = toKstDateString().replace(/-/g, '');
  await downloadWorkbook(workbook, `직원등록_오류목록_${dateSuffix}.xlsx`);
}
