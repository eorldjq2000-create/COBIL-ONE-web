import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '../../');

// 16 audited dynamic routes under Next.js 15+ / Next 16 Promise params requirement
const AUDITED_DYNAMIC_ROUTES = [
  'apps/admin/src/app/api/admin/companies/[code]/integrations/route.ts',
  'apps/admin/src/app/api/admin/integrations/[provider]/test/route.ts',
  'apps/admin/src/app/api/admin/integrations/[section]/route.ts',
  'src/app/api/billing/refund-requests/[paymentId]/route.ts',
  'src/app/api/finance/fixed-assets/[id]/dispose/route.ts',
  'src/app/api/finance/fixed-assets/[id]/route.ts',
  'src/app/api/hr/withholding/[yearMonth]/export/route.ts',
  'src/app/api/hr/withholding/[yearMonth]/finalize/route.ts',
  'src/app/api/hr/withholding/[yearMonth]/route.ts',
  'src/app/api/qms/certifications/[id]/route.ts',
  'src/app/api/sales/samples/[id]/route.ts',
  'src/app/api/service/tickets/[id]/assign/route.ts',
  'src/app/api/service/tickets/[id]/charge/route.ts',
  'src/app/api/service/tickets/[id]/complete/route.ts',
  'src/app/api/service/tickets/[id]/parts/route.ts',
  'src/app/api/service/tickets/[id]/route.ts',
];

const violations = [];

for (const relPath of AUDITED_DYNAMIC_ROUTES) {
  const fullPath = path.join(rootDir, relPath);
  if (!fs.existsSync(fullPath)) {
    violations.push({ path: relPath, reason: 'FILE_NOT_FOUND' });
    continue;
  }

  const content = fs.readFileSync(fullPath, 'utf8');

  // Match HTTP method functions: GET, POST, PUT, PATCH, DELETE
  const fnRegex = /export\s+(?:async\s+)?function\s+(GET|POST|PUT|PATCH|DELETE)\s*\(\s*([^)]+)\)/g;
  let match;
  while ((match = fnRegex.exec(content)) !== null) {
    const method = match[1];
    const signature = match[2];

    if (!signature.includes('params')) {
      continue;
    }

    // Must be typed as Promise<{ ... }> or RouteContext with Promise
    const hasPromiseParams = /params\s*:\s*Promise</.test(signature) ||
      /context\s*:\s*(?:RouteContext|Promise<|{[^}]*params\s*:\s*Promise<)/.test(signature);

    if (!hasPromiseParams) {
      violations.push({
        path: relPath,
        method,
        reason: 'NON_PROMISE_PARAMS_TYPE',
        signature: signature.trim(),
      });
    }

    // Verify await params is present in the file
    if (!/await\s+params\b/.test(content)) {
      violations.push({
        path: relPath,
        method,
        reason: 'PARAMS_NOT_AWAITED',
      });
    }
  }
}

if (violations.length > 0) {
  console.error('[Route Params Guard] FAILED: Found non-Promise or un-awaited params in dynamic routes:');
  for (const v of violations) {
    console.error(`  - ${v.path} [${v.method || 'ALL'}]: ${v.reason} ${v.signature ? `(${v.signature})` : ''}`);
  }
  process.exit(1);
} else {
  console.log(`[Route Params Guard] PASSED: All ${AUDITED_DYNAMIC_ROUTES.length} audited dynamic routes enforce Promise params.`);
  process.exit(0);
}
