/**
 * CSV Export Utility
 * Handles RFC4180 escaping, UTF-8 BOM insertion for Excel compatibility,
 * and Firestore Timestamp conversion to KST.
 */

export function buildCsvContent(rows: any[], headers: string[]): string {
  const BOM = '\uFEFF';
  const csvContent = [
    headers.join(','),
    ...rows.map((row) => {
      return headers
        .map((fieldName) => {
          let field = row[fieldName];
          if (field === null || field === undefined) {
            field = '';
          } else if (typeof field === 'object') {
            if (field.seconds && typeof field.seconds === 'number') {
              field = new Date(field.seconds * 1000).toLocaleString('ko-KR', {
                timeZone: 'Asia/Seoul',
              });
            } else {
              field = JSON.stringify(field);
            }
          } else {
            field = String(field);
          }

          field = field.replace(/"/g, '""');
          if (field.includes(',') || field.includes('"') || field.includes('\n')) {
            field = `"${field}"`;
          }
          return field;
        })
        .join(',');
    }),
  ].join('\n');

  return BOM + csvContent;
}

export function exportToCsv(filename: string, rows: any[], headers: string[]): void {
  if (!rows || !rows.length) {
    if (typeof alert === 'function') {
      alert('추출할 데이터가 없습니다.');
    }
    return;
  }

  const content = buildCsvContent(rows, headers);
  if (typeof document === 'undefined') return;

  const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
  const link = document.createElement('a');

  if (typeof navigator !== 'undefined' && (navigator as any).msSaveBlob) {
    (navigator as any).msSaveBlob(blob, filename);
  } else {
    const url = URL.createObjectURL(blob);
    link.setAttribute('href', url);
    link.setAttribute('download', filename);
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }
}
