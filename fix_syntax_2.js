const fs = require('fs');
const path = require('path');

function replaceInFile(filePath, findReplacePairs) {
  const fullPath = path.join(__dirname, filePath);
  if (!fs.existsSync(fullPath)) return;
  let content = fs.readFileSync(fullPath, 'utf8');
  let original = content;
  
  for (const {find, replace} of findReplacePairs) {
    content = content.split(find).join(replace);
  }
  
  if (content !== original) {
    fs.writeFileSync(fullPath, content, 'utf8');
    console.log('Fixed:', filePath);
  }
}

replaceInFile('src/app/[lang]/billing/page.tsx', [
  { find: '{formatCurrency(pkg.originalPrice?)}', replace: '{pkg.originalPrice ? formatCurrency(pkg.originalPrice) : ""}' }
]);

replaceInFile('src/components/ai/ValidationGuardConsole.tsx', [
  { find: '`결재 금액: ${formatCurrency(proposal.data.amount || 0)}. 슬라이더를 밀면 즉시 원장 DB에 반영되며 AI의 행위에 대해 관리자가 연대 책임을 집니다.`', replace: '`결재 금액: ${formatCurrency(proposal.data.amount || 0)}. 슬라이더를 밀면 즉시 원장 DB에 반영되며 AI의 행위에 대해 관리자가 연대 책임을 집니다.`}' }
]);

replaceInFile('src/components/approval/ApprovalDocTable.tsx', [
  { find: '{item.amount ? formatCurrency(item.amount) : \'-\'', replace: '{item.amount ? formatCurrency(item.amount) : \'-\'}' }
]);

replaceInFile('src/components/hr/HrPayrollTab.tsx', [
  { find: '{formatCurrency(p.net_pay?)}', replace: '{p.net_pay ? formatCurrency(p.net_pay) : ""}' }
]);

replaceInFile('src/components/hr/PayrollTab.tsx', [
  { find: '{formatCurrency(p.bonus?)}', replace: '{p.bonus ? formatCurrency(p.bonus) : ""}' },
  { find: '{formatCurrency(p.deduction?)}', replace: '{p.deduction ? formatCurrency(p.deduction) : ""}' },
  { find: '{formatCurrency(p.net_pay?)}', replace: '{p.net_pay ? formatCurrency(p.net_pay) : ""}' }
]);

replaceInFile('src/components/sales/SalesTab.tsx', [
  { find: '{formatCurrency(order.amount?)}', replace: '{order.amount ? formatCurrency(order.amount) : ""}' }
]);
