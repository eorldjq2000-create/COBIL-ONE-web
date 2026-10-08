import type { ReceiptData } from './receiptData.logic';
import { UNVERIFIED_DISCLAIMER } from './statementColumns';

export function escapeHtml(value: unknown): string {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function generateReceiptPrintHtml(receipt: ReceiptData): string {
  const isUnverified = !receipt.verified;
  const warningText = receipt.warningNote || UNVERIFIED_DISCLAIMER;

  const warningBanner = isUnverified
    ? `<div class="warning-banner">${escapeHtml(warningText)}</div>`
    : '';

  const fieldRows = receipt.fields
    .filter((f) => f.category !== 'info')
    .map((f) => {
      const valStr = typeof f.value === 'number' && f.value < 0
        ? `<span class="negative">${escapeHtml(f.formatted)}</span>`
        : escapeHtml(f.formatted);
      return `<tr>
        <th class="label-cell">${escapeHtml(f.label)}</th>
        <td class="value-cell">${valStr}</td>
      </tr>`;
    })
    .join('\n');

  return `<!DOCTYPE html>
<html lang="ko">
<head>
  <meta charset="utf-8">
  <title>${escapeHtml(receipt.year)}년 귀속 근로소득 원천징수영수증</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Malgun Gothic", sans-serif; margin: 20px; color: #111827; }
    .warning-banner { background-color: #fef2f2; border: 1px solid #f87171; color: #991b1b; padding: 10px 14px; margin-bottom: 16px; font-weight: bold; border-radius: 4px; text-align: center; }
    .header { text-align: center; margin-bottom: 24px; border-bottom: 2px solid #111827; padding-bottom: 12px; }
    .header h1 { margin: 0 0 6px 0; font-size: 20px; }
    .header p { margin: 0; font-size: 13px; color: #4b5563; }
    .info-table, .data-table { width: 100%; border-collapse: collapse; margin-bottom: 20px; font-size: 13px; }
    .info-table th, .info-table td, .data-table th, .data-table td { border: 1px solid #d1d5db; padding: 8px 10px; }
    .info-table th { background-color: #f9fafb; text-align: left; width: 15%; }
    .data-table th.label-cell { background-color: #f9fafb; text-align: left; width: 45%; }
    .data-table td.value-cell { text-align: right; width: 55%; font-variant-numeric: tabular-nums; }
    .negative { color: #dc2626; font-weight: 600; }
    .partial-tag { color: #b45309; font-weight: 500; }
    @media print { body { margin: 0; } .warning-banner { border-color: #000; color: #000; } }
  </style>
</head>
<body>
  ${warningBanner}
  <div class="header">
    <h1>${escapeHtml(receipt.year)}년 귀속 근로소득 원천징수영수증 (연말정산용)</h1>
    <p>소득세법 제143조 및 동법 시행령 제196조</p>
  </div>

  <table class="info-table">
    <tr>
      <th>성명</th>
      <td>${escapeHtml(receipt.employee_name)}</td>
      <th>주민등록번호</th>
      <td></td>
    </tr>
    <tr>
      <th>근무기간</th>
      <td colspan="3">
        ${escapeHtml(receipt.periodLabel)}
        ${receipt.isPartialYear ? '<span class="partial-tag">[중도입사/퇴사]</span>' : ''}
      </td>
    </tr>
  </table>

  <table class="data-table">
    <tbody>
      ${fieldRows}
    </tbody>
  </table>
</body>
</html>`;
}
