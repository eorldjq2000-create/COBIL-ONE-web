export function calculateCurrentAllowance(docs: any[]): number {
  let currentAllowance = 0;
  docs.forEach((doc: any) => {
    const data = doc.data();
    if (data.status !== 'REJECTED') {
      if (Array.isArray(data.lines)) {
        data.lines.forEach((l: any) => {
          if (l.account_code === '109') {
            currentAllowance += Number(l.credit || 0);
          }
        });
      } else {
        currentAllowance += Number(data.credit || data.total_amount || 0);
      }
    }
  });
  return currentAllowance;
}
