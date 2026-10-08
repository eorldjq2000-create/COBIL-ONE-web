import type { FilingRow } from './filingRows.logic';
import { type HrFilingProfile, validateHrFilingProfile } from './filingColumns';

export const NOTICE_LAYOUT_UNVERIFIED =
  '※ 세무사 검증 전 참고용 — 신고에 사용 금지 (layoutVerified: false)';

export interface FilingPrintData {
  title: string;
  layoutVerified: false;
  notice: string;
  profile: HrFilingProfile;
  rows: FilingRow[];
}

export function escapeHtml(value: unknown): string {
  if (value === null || value === undefined) {
    return '';
  }
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function buildFilingPrintData(params: {
  rows: FilingRow[];
  profile: HrFilingProfile;
  title?: string;
}): FilingPrintData {
  validateHrFilingProfile(params.profile);

  return {
    title: params.title ?? '4대보험 취득·상실 신고 자료',
    layoutVerified: false,
    notice: NOTICE_LAYOUT_UNVERIFIED,
    profile: params.profile,
    rows: params.rows,
  };
}

export function generateFilingPrintHtml(params: {
  rows: FilingRow[];
  profile: HrFilingProfile;
  title?: string;
}): string {
  const data = buildFilingPrintData(params);
  const { title, notice, profile, rows } = data;

  const isAllLose = rows.length > 0 && rows.every((r) => r.type === 'LOSE');

  const tableHeader = isAllLose
    ? `<tr>
        <th>성명</th>
        <th>주민등록번호</th>
        <th>상실일</th>
        <th>상실사유코드</th>
      </tr>`
    : `<tr>
        <th>성명</th>
        <th>주민등록번호</th>
        <th>취득일</th>
        <th>보수월액</th>
        <th>국민연금</th>
        <th>건강보험</th>
        <th>고용보험</th>
        <th>산재보험</th>
        <th>취득사유코드</th>
      </tr>`;

  const tableBody = rows
    .map((row) => {
      if (row.type === 'LOSE') {
        return `<tr>
          <td>${escapeHtml(row.성명)}</td>
          <td></td>
          <td>${escapeHtml(row.상실일)}</td>
          <td>${escapeHtml(row.상실사유코드)}</td>
        </tr>`;
      }
      return `<tr>
        <td>${escapeHtml(row.성명)}</td>
        <td></td>
        <td>${escapeHtml(row.취득일)}</td>
        <td>${row.보수월액 != null ? escapeHtml(row.보수월액.toLocaleString('ko-KR')) : '<span class="missing">미입력</span>'}</td>
        <td>${escapeHtml(row.국민연금)}</td>
        <td>${escapeHtml(row.건강보험)}</td>
        <td>${escapeHtml(row.고용보험)}</td>
        <td>${escapeHtml(row.산재보험)}</td>
        <td>${escapeHtml(row.사유코드)}</td>
      </tr>`;
    })
    .join('\n');

  return `<!DOCTYPE html>
<html lang="ko">
<head>
  <meta charset="utf-8">
  <title>${escapeHtml(title)}</title>
  <style>
    body { font-family: sans-serif; padding: 20px; color: #222; }
    .notice { background: #fee2e2; border: 1px solid #ef4444; color: #b91c1c; padding: 10px; font-weight: bold; margin-bottom: 20px; }
    .profile-box { border: 1px solid #ccc; padding: 12px; margin-bottom: 20px; }
    table { width: 100%; border-collapse: collapse; margin-top: 10px; }
    th, td { border: 1px solid #ddd; padding: 8px; text-align: center; }
    th { background: #f3f4f6; }
    .missing { color: #dc2626; font-size: 0.9em; }
  </style>
</head>
<body>
  <div class="notice">${escapeHtml(notice)}</div>
  <h1>${escapeHtml(title)}</h1>
  <div class="profile-box">
    <strong>사업장 정보</strong><br>
    사업자등록번호: ${escapeHtml(profile.business_reg_no)} | 
    사업장관리번호: ${escapeHtml(profile.insurance_site_no)} | 
    대표자명: ${escapeHtml(profile.employer_name)}
    ${profile.company_name ? ` | 상호: ${escapeHtml(profile.company_name)}` : ''}
  </div>
  <table>
    <thead>${tableHeader}</thead>
    <tbody>${tableBody}</tbody>
  </table>
</body>
</html>`;
}
