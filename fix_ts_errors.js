const fs = require('fs');
const path = require('path');

function replaceInFile(filePath, replacements) {
  const fullPath = path.join(__dirname, filePath);
  if (!fs.existsSync(fullPath)) return;
  let content = fs.readFileSync(fullPath, 'utf8');
  for (const { find, replace } of replacements) {
    content = content.replace(find, replace);
  }
  fs.writeFileSync(fullPath, content, 'utf8');
}

function injectFormatCurrency(filePath) {
  const fullPath = path.join(__dirname, filePath);
  if (!fs.existsSync(fullPath)) return;
  let content = fs.readFileSync(fullPath, 'utf8');
  if (!content.includes('const formatCurrency =')) {
    // inject after imports
    const lines = content.split('\n');
    const lastImportIndex = lines.findLastIndex(l => l.startsWith('import '));
    if (lastImportIndex !== -1) {
      lines.splice(lastImportIndex + 1, 0, '\nconst formatCurrency = (val: any) => Number(val || 0).toLocaleString();\n');
      fs.writeFileSync(fullPath, lines.join('\n'), 'utf8');
    }
  }
}

// 1. layout.tsx script import
replaceInFile('src/app/layout.tsx', [
  { find: 'import { GoogleAnalytics } from "@next/third-parties/google";', replace: 'import { GoogleAnalytics } from "@next/third-parties/google";\nimport Script from "next/script";' }
]);

// 2. route.ts unstable_after
replaceInFile('src/app/api/companies/delete/route.ts', [
  { find: 'import { NextResponse, unstable_after } from "next/server";', replace: 'import { NextResponse } from "next/server";' }
]);

// 3. inject formatCurrency
const filesToInject = [
  'src/app/[lang]/page.tsx',
  'src/app/api/portone/pay-with-credits/route.ts',
  'src/app/page.tsx',
  'src/components/finance/TreasuryAlert.tsx',
  'src/components/inventory/MasterItemTable.tsx',
  'src/hooks/useAiContextBuilder.ts'
];

for (const file of filesToInject) {
  injectFormatCurrency(file);
}

console.log('Fix script applied.');
