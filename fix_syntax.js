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
  { find: '{formatCurrency(mod.originalPrice?)}', replace: '{mod.originalPrice ? formatCurrency(mod.originalPrice) : ""}' }
]);

replaceInFile('src/app/[lang]/settings/billing/page.tsx', [
  { find: '{formatCurrency(mod.originalPrice?)}', replace: '{mod.originalPrice ? formatCurrency(mod.originalPrice) : ""}' }
]);

replaceInFile('src/components/ai/ValidationGuardConsole.tsx', [
  { 
    find: 'formatCurrency(`결재 금액: ${proposal.data.amount?)}. 슬라이더를 밀면 즉시 원장 DB에 반영되며 AI의 행위에 대해 관리자가 연대 책임을 집니다.`}', 
    replace: '`결재 금액: ${formatCurrency(proposal.data.amount || 0)}. 슬라이더를 밀면 즉시 원장 DB에 반영되며 AI의 행위에 대해 관리자가 연대 책임을 집니다.`' 
  }
]);

replaceInFile('src/components/approval/ApprovalDocTable.tsx', [
  { find: 'formatCurrency(item.amount ? `${item.amount)}` : \'-\'}', replace: 'item.amount ? formatCurrency(item.amount) : \'-\'' }
]);

replaceInFile('src/components/finance/ExpenseCalendarGrid.tsx', [
  { find: '{formatCurrency(dayTotalAmount > 0 && (', replace: '{dayTotalAmount > 0 && (' },
  { find: '{dayTotalAmount)}</span>', replace: '{formatCurrency(dayTotalAmount)}</span>' }
]);

replaceInFile('src/components/hr/HrPayrollTab.tsx', [
  { find: '{formatCurrency(p.base_salary?)}</td>', replace: '{p.base_salary ? formatCurrency(p.base_salary) : "" }</td>' },
  { find: '+{p.bonus?.toLocaleString()}</span> / <span className="text-red-500">-{p.deductions?.toLocaleString()}</span>', replace: '+{p.bonus ? formatCurrency(p.bonus) : "0"}</span> / <span className="text-red-500">-{p.deductions ? formatCurrency(p.deductions) : "0"}</span>' },
  { find: '+{formatCurrency(p.bonus?)}</span> / <span className="text-red-500">-{formatCurrency(p.deductions?)}</span>', replace: '+{p.bonus ? formatCurrency(p.bonus) : "0"}</span> / <span className="text-red-500">-{p.deductions ? formatCurrency(p.deductions) : "0"}</span>' },
  { find: 'formatCurrency(p.net_salary)}', replace: 'formatCurrency(p.net_salary)' }
]);

replaceInFile('src/components/hr/PayrollTab.tsx', [
  { find: '{formatCurrency(p.base_salary?)}</td>', replace: '{p.base_salary ? formatCurrency(p.base_salary) : "" }</td>' },
  { find: '+{formatCurrency(p.bonus?)}</span> / <span className="text-red-500">-{formatCurrency(p.deductions?)}</span>', replace: '+{p.bonus ? formatCurrency(p.bonus) : "0"}</span> / <span className="text-red-500">-{p.deductions ? formatCurrency(p.deductions) : "0"}</span>' },
  { find: '+{p.bonus?.toLocaleString()}</span> / <span className="text-red-500">-{p.deductions?.toLocaleString()}</span>', replace: '+{p.bonus ? formatCurrency(p.bonus) : "0"}</span> / <span className="text-red-500">-{p.deductions ? formatCurrency(p.deductions) : "0"}</span>' },
  { find: 'formatCurrency(p.net_salary)}', replace: 'formatCurrency(p.net_salary)' }
]);

replaceInFile('src/components/sales/SalesTab.tsx', [
  { find: '{formatCurrency(m.totalAmount?)}</span>', replace: '{m.totalAmount ? formatCurrency(m.totalAmount) : ""}</span>' }
]);

// TaxRuleEngine.tsx
replaceInFile('src/components/finance/TaxRuleEngine.tsx', [
  { find: 'if (res.ok) {formatCurrency(', replace: 'if (res.ok) {' },
  { find: '} else {formatCurrency(', replace: '} else {' },
  { find: 'catch {formatCurrency(', replace: 'catch {' },
  { find: '${data.verifiedAmount)}', replace: '${formatCurrency(data.verifiedAmount)}' },
  { find: '${Math.round(clientCalc))}', replace: '${formatCurrency(Math.round(clientCalc))}' },
  { find: '${data.penaltyAmount)}', replace: '${formatCurrency(data.penaltyAmount)}' },
  { find: '${Math.round(localPenalty))}', replace: '${formatCurrency(Math.round(localPenalty))}' },
  { find: '${formatCurrency(data.amount))}', replace: '${formatCurrency(data.amount)}' }
]);
