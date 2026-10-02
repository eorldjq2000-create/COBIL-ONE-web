import { RankWeight, RankType } from '@/constants/rankWeight';
import { toKstDateString } from '@/lib/kst';
import { addDaysCivil, daysInMonth } from '@/lib/hr/leaveEntitlement';

export const ALLOWED_INVITE_RANKS = ['사원', '주임', '대리', '과장', '차장', '팀장', '부장'] as const;

export interface RawRowItem { [header: string]: unknown; }
export interface ValidatedInviteRowData {
  name: string; email?: string; phone?: string; rank: string;
  department?: string; join_date?: string; employee_id?: string; branch?: string;
}
export interface RowError { code: string; message: string; }
export interface RowValidationResult { row: number; ok: boolean; data?: ValidatedInviteRowData; errors?: RowError[]; }
export interface ValidateInviteRowsOptions {
  callerRole: string; callerRank?: string; validBranches?: string[];
  existingEmployeeIds?: Set<string>; pendingEmployeeIds?: Set<string>;
  pendingNamePhones?: Set<string>; todayKst?: string;
}
export interface ParseResult {
  rows: RowValidationResult[]; ignoredColumns: string[];
  total: number; valid: number; invalid: number;
}

const IGNORED_HEADER_REGEX = /^(주민등록번호|주민번호|계좌|계좌번호)$/;
const HEADER_ALIASES: Record<string, string> = {
  이름: 'name', 성명: 'name', name: 'name', 이메일: 'email', email: 'email',
  휴대폰: 'phone', 전화: 'phone', 연락처: 'phone', phone: 'phone',
  직급: 'rank', rank: 'rank', 부서: 'department', department: 'department',
  입사일: 'join_date', 입사일자: 'join_date', join_date: 'join_date',
  사번: 'employee_id', employee_id: 'employee_id', 지점: 'branch', branch: 'branch',
};

function normalizeHeader(h: string): string { return h.replace(/\s+/g, '').toLowerCase(); }
function normalizeDate(val: unknown): string | null {
  if (!val) return null;
  if (val instanceof Date) return toKstDateString(val);
  const s = String(val).trim().replace(/\//g, '-');
  return s || null;
}
function validateJoinDate(dateStr: string, todayKst: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false;
  const [y, m, d] = dateStr.split('-').map(Number);
  if (m < 1 || m > 12) return false;
  const maxD = daysInMonth(y, m);
  if (d < 1 || d > maxD) return false;
  return dateStr >= '1950-01-01' && dateStr <= addDaysCivil(todayKst, 31);
}

export function validateInviteRows(rawRows: RawRowItem[], options: ValidateInviteRowsOptions): ParseResult {
  const ignoredColsSet = new Set<string>();
  const todayKst = options.todayKst || toKstDateString();
  const callerIsMaster = options.callerRole === 'master';
  const callerRankName = (options.callerRank as RankType) || (callerIsMaster ? '대표' : '사원');
  const callerWeight = RankWeight[callerRankName] || 10;
  const fileEmployeeIds = new Set<string>();
  const fileNamePhones = new Set<string>();
  const rowResults: RowValidationResult[] = [];

  rawRows.forEach((raw, idx) => {
    const rowNum = idx + 2;
    const errors: RowError[] = [];
    const mapped: Record<string, string> = {};

    for (const [k, v] of Object.entries(raw)) {
      const normK = normalizeHeader(k);
      if (IGNORED_HEADER_REGEX.test(normK)) { ignoredColsSet.add(k); continue; }
      const field = HEADER_ALIASES[normK];
      if (field && v !== undefined && v !== null) {
        const valStr = v instanceof Date ? toKstDateString(v) : String(v).trim();
        if (valStr) mapped[field] = valStr;
      }
    }

    const name = mapped.name || '';
    if (!name) errors.push({ code: 'NAME_REQUIRED', message: '이름이 비어있습니다.' });
    else if (name.length > 50) errors.push({ code: 'NAME_TOO_LONG', message: '이름은 최대 50자까지 허용됩니다.' });

    let cleanPhone: string | undefined;
    if (mapped.phone) {
      const digits = mapped.phone.replace(/[\s-]/g, '');
      if (!/^\d{9,11}$/.test(digits)) errors.push({ code: 'PHONE_INVALID', message: '휴대폰 번호는 9~11자리 숫자여야 합니다.' });
      else cleanPhone = digits;
    }

    const rawRank = mapped.rank || '사원';
    if (!ALLOWED_INVITE_RANKS.includes(rawRank as typeof ALLOWED_INVITE_RANKS[number])) {
      errors.push({ code: 'RANK_UNKNOWN', message: `허용되지 않은 직급입니다: ${rawRank}` });
    } else if (!callerIsMaster && (RankWeight[rawRank as RankType] || 10) >= callerWeight) {
      errors.push({ code: 'RANK_NOT_ALLOWED', message: '호출자보다 같거나 높은 직급은 초대할 수 없습니다.' });
    }

    const normDate = normalizeDate(mapped.join_date);
    if (normDate && !validateJoinDate(normDate, todayKst)) {
      errors.push({ code: 'DATE_INVALID', message: '입사일은 1950-01-01부터 오늘 기준 31일 후 사이의 유효한 날짜여야 합니다.' });
    }

    const branch = mapped.branch;
    if (branch && options.validBranches && !options.validBranches.includes(branch)) {
      errors.push({ code: 'UNKNOWN_BRANCH', message: `등록되지 않은 지점입니다: ${branch}` });
    }

    const empId = mapped.employee_id?.toUpperCase();
    if (empId) {
      if (fileEmployeeIds.has(empId)) errors.push({ code: 'DUPLICATE_IN_FILE', message: `파일 내 중복된 사번입니다: ${empId}` });
      else fileEmployeeIds.add(empId);
      if (options.existingEmployeeIds?.has(empId)) errors.push({ code: 'DUPLICATE_EMPLOYEE_ID', message: `이미 등록된 사번입니다: ${empId}` });
      else if (options.pendingEmployeeIds?.has(empId)) errors.push({ code: 'DUPLICATE_PENDING', message: `이미 대기 중인 초대의 사번입니다: ${empId}` });
    }

    if (name && cleanPhone) {
      const npKey = `${name}:${cleanPhone}`;
      if (fileNamePhones.has(npKey)) errors.push({ code: 'DUPLICATE_IN_FILE', message: `파일 내 이름과 휴대폰 번호가 중복됩니다: ${name}` });
      else fileNamePhones.add(npKey);
      if (options.pendingNamePhones?.has(npKey)) errors.push({ code: 'DUPLICATE_PENDING', message: `이미 동일한 이름과 연락처의 대기 초대가 있습니다: ${name}` });
    }

    if (errors.length > 0) rowResults.push({ row: rowNum, ok: false, errors });
    else rowResults.push({
      row: rowNum, ok: true,
      data: { name, email: mapped.email, phone: cleanPhone, rank: rawRank, department: mapped.department, join_date: normDate || undefined, employee_id: mapped.employee_id, branch },
    });
  });

  const valid = rowResults.filter((r) => r.ok).length;
  return { rows: rowResults, ignoredColumns: Array.from(ignoredColsSet), total: rowResults.length, valid, invalid: rowResults.length - valid };
}
