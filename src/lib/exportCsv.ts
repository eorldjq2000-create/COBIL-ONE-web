export function exportToCsv(filename: string, rows: any[], headers: string[]) {
  if (!rows || !rows.length) {
    alert('추출할 데이터가 없습니다.');
    return;
  }

  // BOM for Excel to recognize UTF-8
  const BOM = '\uFEFF';
  
  const csvContent = [
    headers.join(','),
    ...rows.map(row => {
      return headers.map(fieldName => {
        let field = row[fieldName];
        if (field === null || field === undefined) {
          field = '';
        } else if (typeof field === 'object') {
          // Handle Firestore Timestamps
          if (field.seconds) {
            field = new Date(field.seconds * 1000).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' });
          } else {
            field = JSON.stringify(field);
          }
        } else {
          field = String(field);
        }
        
        // Escape quotes and wrap in quotes if contains comma
        field = field.replace(/"/g, '""');
        if (field.includes(',') || field.includes('"') || field.includes('\n')) {
          field = `"${field}"`;
        }
        return field;
      }).join(',');
    })
  ].join('\n');

  const blob = new Blob([BOM + csvContent], { type: 'text/csv;charset=utf-8;' });
  const link = document.createElement('a');
  
  if ((navigator as any).msSaveBlob) { // IE 10+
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
