const fs = require('fs');
const path = require('path');

function inspectFile(filePath, lineNum) {
  const fullPath = path.join(__dirname, filePath);
  if (!fs.existsSync(fullPath)) return;
  const content = fs.readFileSync(fullPath, 'utf8').split('\n');
  console.log(`\n--- ${filePath} : ${lineNum} ---`);
  for (let i = Math.max(0, lineNum - 3); i < Math.min(content.length, lineNum + 3); i++) {
    console.log(`${i+1}: ${content[i]}`);
  }
}

inspectFile('src/app/[lang]/billing/page.tsx', 438);
inspectFile('src/components/ai/ValidationGuardConsole.tsx', 164);
inspectFile('src/components/approval/ApprovalDocTable.tsx', 140);
inspectFile('src/components/hr/HrPayrollTab.tsx', 174);
inspectFile('src/components/hr/PayrollTab.tsx', 311);
inspectFile('src/components/sales/SalesTab.tsx', 145);
