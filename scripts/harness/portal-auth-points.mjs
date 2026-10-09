import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '../../');
const srcDir = path.join(rootDir, 'src');

function walk(dir) {
  let results = [];
  if (!fs.existsSync(dir)) return results;
  const list = fs.readdirSync(dir);
  for (const item of list) {
    const fullPath = path.join(dir, item);
    const stat = fs.statSync(fullPath);
    if (stat.isDirectory()) {
      if (item !== 'node_modules' && item !== '.next') results = results.concat(walk(fullPath));
    } else if (/\.(ts|tsx|js|mjs)$/.test(item)) {
      results.push(fullPath);
    }
  }
  return results;
}

const allSrcFiles = walk(srcDir);
const nonTestFiles = allSrcFiles.filter(f => {
  const norm = f.replace(/\\/g, '/');
  return !norm.includes('.test.') && !norm.includes('.spec.') &&
    !norm.includes('testHelpers') && !norm.includes('/testing/') && !norm.includes('/tests/');
});

let failed = false;

// 1. §2-2 표에 없는 검증 함수 호출 파일 검사
const AUTH_FUNCS_PATTERN = /\b(verifyIdToken|verifySessionCookie|verifyUser|verifyTokenWithMfa|verifyFirebaseIdToken|createSessionCookie|resolveUidFromRequest|verifyIdentity)\b/;

const ALLOWED_AUTH_CALLERS = new Set(["src/app/api/ai/advanced/route.ts","src/app/api/ai/feedback/route.ts","src/app/api/ai/scrape/route.ts","src/app/api/ai/tokens/refund-requests/route.ts","src/app/api/ai/tokens/route.ts","src/app/api/ai/usage/route.ts","src/app/api/analytics/abc/route.ts","src/app/api/analytics/bi/route.ts","src/app/api/approval/approve/route.ts","src/app/api/approval/doc/route.ts","src/app/api/approval/docs/route.ts","src/app/api/approval/forms/route.ts","src/app/api/approval/policy/route.ts","src/app/api/approval/proxy-delegate/route.ts","src/app/api/approval/verify/route.ts","src/app/api/assets/upload-url/route.ts","src/app/api/audit/access-log-reviews/route.ts","src/app/api/audit/access-logs/route.ts","src/app/api/audit/access/route.ts","src/app/api/audit/retention-override/route.ts","src/app/api/audit/worm/rollback/route.ts","src/app/api/audit/worm/route.ts","src/app/api/auth/leave-company/route.ts","src/app/api/auth/logout/route.ts","src/app/api/auth/mfa/setup/route.ts","src/app/api/auth/mfa/unenroll/route.ts","src/app/api/auth/mfa/verify-and-enroll/route.ts","src/app/api/auth/mfa/verify-backup-code/route.ts","src/app/api/auth/mfa/verify-login/route.ts","src/app/api/auth/recover-account/route.ts","src/app/api/auth/register-master/route.ts","src/app/api/auth/register-staff/route.ts","src/app/api/auth/session/route.ts","src/app/api/auth/set-token-cookie/route.ts","src/app/api/auth/withdraw/route.ts","src/app/api/billing/auto-pay/route.ts","src/app/api/billing/payments/route.ts","src/app/api/billing/price-notices/[target]/route.ts","src/app/api/billing/price-notices/route.ts","src/app/api/billing/refund-requests/[paymentId]/route.ts","src/app/api/billing/refund-requests/route.ts","src/app/api/collaboration/calendar/route.ts","src/app/api/collaboration/messenger/read/route.ts","src/app/api/collaboration/messenger/send/route.ts","src/app/api/collaboration/route.ts","src/app/api/collaboration/tasks/route.ts","src/app/api/companies/approve-staff/route.ts","src/app/api/companies/branch-isolation/route.ts","src/app/api/companies/branches-collection/route.ts","src/app/api/companies/branches/codes/route.ts","src/app/api/companies/branches/route.ts","src/app/api/companies/create-personal/route.ts","src/app/api/companies/delete/route.ts","src/app/api/companies/join/route.ts","src/app/api/companies/onboarding/route.ts","src/app/api/companies/profile/route.ts","src/app/api/companies/seed-demo/route.ts","src/app/api/companies/staff-modules/route.ts","src/app/api/companies/staff-update/route.ts","src/app/api/company/seat-status/route.ts","src/app/api/crm/ocr/business-card/route.ts","src/app/api/dashboard/events/route.ts","src/app/api/dashboard/excel-upload/route.ts","src/app/api/dashboard/stats/route.ts","src/app/api/export/[entity]/route.ts","src/app/api/external-apis/business-check/route.ts","src/app/api/external-apis/nts/route.ts","src/app/api/external-apis/ocr/route.ts","src/app/api/external-apis/tracking/route.ts","src/app/api/external-apis/translate/route.ts","src/app/api/finance/aging/journal/route.ts","src/app/api/finance/aging/route.ts","src/app/api/finance/bank/accounts/route.ts","src/app/api/finance/bank/transactions/bankApi.ts","src/app/api/finance/budget/entries/route.ts","src/app/api/finance/budget/policy/route.ts","src/app/api/finance/budget/route.ts","src/app/api/finance/cards/claim/route.ts","src/app/api/finance/cards/codef/connection/route.ts","src/app/api/finance/cards/codef/sync/route.ts","src/app/api/finance/cards/manual/route.ts","src/app/api/finance/cash-flow/forecast/route.ts","src/app/api/finance/cash-flows/route.ts","src/app/api/finance/counterparties/[id]/route.ts","src/app/api/finance/counterparties/route.ts","src/app/api/finance/expenses/route.ts","src/app/api/finance/fallback/route.ts","src/app/api/finance/fixed-assets/[id]/dispose/route.ts","src/app/api/finance/fixed-assets/[id]/route.ts","src/app/api/finance/fixed-assets/depreciation/run/route.ts","src/app/api/finance/fixed-assets/route.ts","src/app/api/finance/initial-data/route.ts","src/app/api/finance/journal-entries/route.ts","src/app/api/finance/journal/batch/route.ts","src/app/api/finance/journal/extend/route.ts","src/app/api/finance/journal/ocr-submit/route.ts","src/app/api/finance/journal/ocr/route.ts","src/app/api/finance/journal/receipt-proxy/route.ts","src/app/api/finance/journal/reverse/route.ts","src/app/api/finance/journal/status/route.ts","src/app/api/finance/journal/templates/route.ts","src/app/api/finance/journal/update/route.ts","src/app/api/finance/ledger/aging/route.ts","src/app/api/finance/ledger/allocations/[id]/void/route.ts","src/app/api/finance/ledger/allocations/route.ts","src/app/api/finance/ledger/manual/route.ts","src/app/api/finance/ledger/route.ts","src/app/api/finance/ledger/suggest/route.ts","src/app/api/finance/opening-balance/route.ts","src/app/api/finance/quick-expense/route.ts","src/app/api/finance/route.ts","src/app/api/finance/settings/month-lock/route.ts","src/app/api/finance/settings/posting-mode/route.ts","src/app/api/finance/statements/route.ts","src/app/api/finance/tax/ocr/route.ts","src/app/api/finance/tax/route.ts","src/app/api/finance/vat/route.ts","src/app/api/hr/attendance/route.ts","src/app/api/hr/contracts/route.ts","src/app/api/hr/departments/route.ts","src/app/api/hr/education/route.ts","src/app/api/hr/evaluations/route.ts","src/app/api/hr/insurance/insuranceGuard.ts","src/app/api/hr/labor-compliance/route.ts","src/app/api/hr/leave-policy/route.ts","src/app/api/hr/leave/adjust/route.ts","src/app/api/hr/leave/balance/route.ts","src/app/api/hr/leave/route.ts","src/app/api/hr/mbo/route.ts","src/app/api/hr/payroll-settings/route.ts","src/app/api/hr/payroll/lock/route.ts","src/app/api/hr/payroll/route.ts","src/app/api/hr/recruiting/download-sar/route.ts","src/app/api/hr/recruiting/route.ts","src/app/api/hr/route.ts","src/app/api/hr/set-claims/route.ts","src/app/api/hr/severance/provision/route.ts","src/app/api/hr/staff-invites/[id]/cancel/route.ts","src/app/api/hr/staff-invites/[id]/reissue/route.ts","src/app/api/hr/staff-invites/import/route.ts","src/app/api/hr/staff-invites/route.ts","src/app/api/hr/staff/effective-permissions/route.ts","src/app/api/hr/staff/route.ts","src/app/api/hr/wbs-timesheet/route.ts","src/app/api/inventory/alarms/route.ts","src/app/api/inventory/excel-import/route.ts","src/app/api/inventory/folders/route.ts","src/app/api/inventory/item-history/route.ts","src/app/api/inventory/items/route.parts.ts","src/app/api/inventory/items/route.ts","src/app/api/inventory/locations/[id]/route.ts","src/app/api/inventory/locations/route.ts","src/app/api/inventory/orders/requests/[id]/route.ts","src/app/api/inventory/orders/requests/route.ts","src/app/api/inventory/orders/route.ts","src/app/api/inventory/scan-resolve/route.ts","src/app/api/inventory/settings/capacity-policy/route.ts","src/app/api/inventory/stock-adjust/route.ts","src/app/api/inventory/transactions/route.ts","src/app/api/inventory/valuation/moving-average/route.ts","src/app/api/logistics/carriers/route.ts","src/app/api/logistics/pipeline/route.ts","src/app/api/logistics/shipments/[id]/confirm/route.ts","src/app/api/logistics/shipments/[id]/deliver/route.ts","src/app/api/logistics/shipments/[id]/tracking-refresh/route.ts","src/app/api/logistics/shipments/[id]/waybill/route.ts","src/app/api/logistics/shipments/instruct/route.ts","src/app/api/logistics/shipments/picking-preview/route.ts","src/app/api/logistics/shipments/route.ts","src/app/api/mrp/explode/route.ts","src/app/api/mrp/generate-po/route.ts","src/app/api/mrp/runs/route.ts","src/app/api/notifications/send/route.ts","src/app/api/portone/billing-key/activate/route.ts","src/app/api/portone/cancel/route.ts","src/app/api/portone/pay-with-credits/route.ts","src/app/api/portone/prepare-subscription/route.ts","src/app/api/portone/prepare-token-purchase/route.ts","src/app/api/portone/resume/route.ts","src/app/api/portone/verify/route.ts","src/app/api/production/bom/route.ts","src/app/api/production/complete/route.ts","src/app/api/production/flush-shots/route.ts","src/app/api/production/micro-stop/route.ts","src/app/api/production/mps/plan-run/route.ts","src/app/api/production/mps/route.ts","src/app/api/production/mrp-calculate/route.ts","src/app/api/production/oee/records/route.ts","src/app/api/production/oee/route.ts","src/app/api/production/orders/route.ts","src/app/api/production/pm/route.ts","src/app/api/production/qc-judgment/route.ts","src/app/api/production/return/route.ts","src/app/api/production/routing/route.ts","src/app/api/production/set-pin/route.ts","src/app/api/production/shifts-sync/route.ts","src/app/api/qms/attachments/extend/route.ts","src/app/api/qms/capas/route.ts","src/app/api/qms/coa/route.ts","src/app/api/qms/inspections/[id]/concession/route.ts","src/app/api/qms/inspections/[id]/execute/route.ts","src/app/api/qms/inspections/route.ts","src/app/api/qms/instruments/calibrations/route.ts","src/app/api/qms/instruments/route.ts","src/app/api/qms/lots/holds/route.ts","src/app/api/qms/lots/route.ts","src/app/api/qms/ncrs/[id]/escalate-capa/route.ts","src/app/api/qms/ncrs/route.ts","src/app/api/qms/report/route.ts","src/app/api/qms/spc/route.ts","src/app/api/qms/specs/route.ts","src/app/api/qms/sqm/route.ts","src/app/api/sales/credit-check/route.ts","src/app/api/sales/crm/customers/[id]/route.ts","src/app/api/sales/crm/customers/route.ts","src/app/api/sales/crm/leads/[id]/route.ts","src/app/api/sales/crm/leads/route.ts","src/app/api/sales/crm/opportunities/route.ts","src/app/api/sales/delete/route.ts","src/app/api/sales/orders/approve/route.ts","src/app/api/sales/price-list/_auth.ts","src/app/api/sales/receivables/route.ts","src/app/api/sales/report/route.ts","src/app/api/sales/returns/route.ts","src/app/api/sales/targets/route.ts","src/app/api/scm/clients/[id]/po-block/route.ts","src/app/api/scm/clients/[id]/route.ts","src/app/api/scm/clients/route.ts","src/app/api/scm/edi856/sftp/route.ts","src/app/api/scm/price-master/route.ts","src/app/api/scm/purchase-orders/approve/route.ts","src/app/api/scm/route.ts","src/app/api/scm/settings/procurement/route.ts","src/app/api/settings/alarms/route.ts","src/app/api/settings/api-keys/[id]/route.ts","src/app/api/settings/api-keys/route.ts","src/app/api/settings/audit-logs/subscribe/route.ts","src/app/api/settings/auto-report/route.ts","src/app/api/settings/backups/route.ts","src/app/api/settings/compliance/route.ts","src/app/api/settings/dashboard/route.ts","src/app/api/settings/integrations/route.ts","src/app/api/settings/module-usage-confirm/route.ts","src/app/api/settings/rank-permissions/route.ts","src/app/api/settings/subscription/cancel-downgrade/route.ts","src/app/api/settings/webhooks/[id]/resend-failed/route.ts","src/app/api/settings/webhooks/[id]/route.ts","src/app/api/settings/webhooks/[id]/test/route.ts","src/app/api/settings/webhooks/deliveries/[deliveryId]/resend/route.ts","src/app/api/settings/webhooks/route.ts","src/app/api/summarize/route.ts","src/app/api/sync/universal/route.ts","src/app/api/system/dlq/resolve/route.ts","src/app/api/system/dlq/route.ts","src/app/api/system/error-logs/route.ts","src/app/api/system/feature-toggles/route.ts","src/app/api/trade/collections/route.ts","src/app/api/trade/pipeline/route.ts","src/app/api/trade/production-orders/route.ts","src/app/api/trade/purchase-orders/route.ts","src/app/api/trade/purchase-requests/[id]/route.ts","src/app/api/trade/purchase-requests/[id]/submit/route.ts","src/app/api/trade/purchase-requests/route.ts","src/app/api/trade/quotations/[id]/convert-to-order/route.ts","src/app/api/trade/quotations/route.ts","src/app/api/trade/rfqs/[id]/award/route.ts","src/app/api/trade/rfqs/[id]/quotes/route.ts","src/app/api/trade/rfqs/[id]/route.ts","src/app/api/trade/rfqs/route.ts","src/app/api/trade/route.ts","src/app/api/trade/sales-orders/import/route.ts","src/app/api/trade/sales-orders/route.ts","src/app/api/warehouse/abc-xyz/route.ts","src/app/api/warehouse/barcode/route.ts","src/app/api/warehouse/branch-transfer/route.ts","src/app/api/warehouse/capacity/route.ts","src/app/api/workflow/stamp/register/route.ts","src/lib/api-auth.ts","src/lib/portal/requirePortalUser.ts","src/lib/verify-firebase-token.ts","src/services/auth.service.ts"]);

const VERIFY_USER_IMPORT_PATTERN = /import\s*\{[^}]*\bverifyUser\b[^}]*\}\s*from\s*['"]@\/lib\/api-auth['"]/;

function isAuthCallerAllowed(content, rel) {
  const matches = content.match(new RegExp(AUTH_FUNCS_PATTERN.source, 'g'));
  if (!matches) return true;
  const funcs = new Set(matches);
  if (funcs.size === 1 && funcs.has('verifyUser') && VERIFY_USER_IMPORT_PATTERN.test(content)) {
    return true;
  }
  return ALLOWED_AUTH_CALLERS.has(rel);
}

if (process.argv.includes('--self-test')) {
  console.log('[Portal Auth Points Gate] --self-test 시작');
  const dummyRel = 'src/app/api/self-test-dummy/route.ts';
  let selfTestPassed = true;

  // ① import { verifyUser } from '@/lib/api-auth' + verifyUser 호출 → 통과
  const test1 = "import { verifyUser } from '@/lib/api-auth';\nconst user = await verifyUser(req);";
  if (isAuthCallerAllowed(test1, dummyRel)) {
    console.log('  PASS ① verifyUser (@/lib/api-auth) 단독 호출 -> 통과');
  } else {
    console.error('  FAIL ① verifyUser (@/lib/api-auth) 단독 호출 -> 기대: 통과, 실제: 실패');
    selfTestPassed = false;
  }

  // ② import { verifyIdToken } from 'firebase-admin/auth' + 호출, 목록 밖 → 실패
  const test2 = "import { verifyIdToken } from 'firebase-admin/auth';\nconst tok = await verifyIdToken(token);";
  if (!isAuthCallerAllowed(test2, dummyRel)) {
    console.log('  PASS ② verifyIdToken 원시 함수 호출 (목록 밖) -> 실패');
  } else {
    console.error('  FAIL ② verifyIdToken 원시 함수 호출 (목록 밖) -> 기대: 실패, 실제: 통과');
    selfTestPassed = false;
  }

  // ③ verifyUser 를 './myAuth' 에서 import → 목록 밖이면 실패
  const test3 = "import { verifyUser } from './myAuth';\nconst user = await verifyUser(req);";
  if (!isAuthCallerAllowed(test3, dummyRel)) {
    console.log('  PASS ③ verifyUser (./myAuth) 임의 import (목록 밖) -> 실패');
  } else {
    console.error('  FAIL ③ verifyUser (./myAuth) 임의 import (목록 밖) -> 기대: 실패, 실제: 통과');
    selfTestPassed = false;
  }

  // ④ api-auth 의 verifyUser + verifyIdToken 둘 다 → 목록 밖이면 실패
  const test4 = "import { verifyUser } from '@/lib/api-auth';\nimport { verifyIdToken } from 'firebase-admin/auth';\nawait verifyUser(req);\nawait verifyIdToken(token);";
  if (!isAuthCallerAllowed(test4, dummyRel)) {
    console.log('  PASS ④ verifyUser + verifyIdToken 복합 호출 (목록 밖) -> 실패');
  } else {
    console.error('  FAIL ④ verifyUser + verifyIdToken 복합 호출 (목록 밖) -> 기대: 실패, 실제: 통과');
    selfTestPassed = false;
  }

  if (selfTestPassed) {
    console.log('[Portal Auth Points Gate] --self-test PASS (4/4 통과)');
    process.exit(0);
  } else {
    console.error('[Portal Auth Points Gate] --self-test FAIL');
    process.exit(1);
  }
}

for (const file of nonTestFiles) {
  const rel = path.relative(rootDir, file).replace(/\\/g, '/');
  const content = fs.readFileSync(file, 'utf8');
  if (!isAuthCallerAllowed(content, rel)) {
    console.error(`[Portal Auth Points Gate FAIL] 허용되지 않은 검증 함수 호출 발견: ${rel}`);
    failed = true;
  }
}

// 2. 2차 검사 ⓐ: requirePortalSession(...allowPendingEmail...) 허용 목록 = 정확한 경로 3개
const ALLOWED_ALLOW_PENDING_CALLERS = new Set([
  'src/app/api/portal/auth/confirm-email/route.ts',
  'src/app/api/portal/auth/logout/route.ts',
  'src/lib/portal/requirePortalUser.ts',
]);

for (const file of nonTestFiles) {
  const rel = path.relative(rootDir, file).replace(/\\/g, '/');
  const content = fs.readFileSync(file, 'utf8');
  if (content.includes('allowPendingEmail')) {
    if (!ALLOWED_ALLOW_PENDING_CALLERS.has(rel)) {
      console.error(`[Portal Auth Points Gate FAIL] allowPendingEmail 허용 목록 위반: ${rel}`);
      failed = true;
    }
  }
}

// 2-1. 새 검사 ⓒ: 문자열 쪼개기 감시 회피 차단
const stringConcatTargetFiles = nonTestFiles.filter(f => {
  const norm = f.replace(/\\/g, '/');
  return norm.includes('src/lib/portal/') || norm.includes('src/app/api/portal/') || norm.endsWith('src/lib/api-auth.ts');
});

for (const file of stringConcatTargetFiles) {
  const rel = path.relative(rootDir, file).replace(/\\/g, '/');
  const content = fs.readFileSync(file, 'utf8');
  const code = content.replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, '');
  if (/['"`]\s*\+\s*['"`]/.test(code) || /\$\{'/.test(code)) {
    console.error(`[Portal Auth Points Gate FAIL] 문자열 쪼개기 감시 회피 패턴 발견: ${rel}`);
    failed = true;
  }
}

// 3. 2차 검사 ⓑ: src/app/api/portal/**/[*]/**/route.ts 마다 isolation*.test.ts 행렬 존재
const portalIdRoutes = nonTestFiles.filter(f => {
  const norm = f.replace(/\\/g, '/');
  return norm.includes('src/app/api/portal/') && norm.includes('/[') && norm.endsWith('/route.ts');
});
if (portalIdRoutes.length > 0) {
  const testFiles = allSrcFiles.filter(f => {
    const norm = f.replace(/\\/g, '/');
    return norm.includes('src/app/api/portal/isolation') && norm.endsWith('.test.ts');
  });
  const testContents = testFiles.map(f => fs.readFileSync(f, 'utf8')).join('\n');
  for (const route of portalIdRoutes) {
    const norm = route.replace(/\\/g, '/');
    const matched = norm.match(/src\/app\/api\/portal\/(.+)\/route\.ts/);
    if (matched && !testContents.includes(matched[1])) {
      console.error(`[Portal Auth Points Gate FAIL] 포털 ID 라우트 격리 시험 누락: ${matched[1]}`);
      failed = true;
    }
  }
}

// 4. 2차 검사 ⓒ: src/app/api/sales/portal-*/**/route.ts 마다 _auth.ts import 필수, verifyUser 직접 호출 0
const salesPortalRoutes = nonTestFiles.filter(f => {
  const norm = f.replace(/\\/g, '/');
  return norm.includes('src/app/api/sales/portal-') && norm.endsWith('/route.ts');
});
for (const route of salesPortalRoutes) {
  const rel = path.relative(rootDir, route).replace(/\\/g, '/');
  const content = fs.readFileSync(route, 'utf8');
  if (!content.includes('_auth') && !content.includes('_auth.ts')) {
    console.error(`[Portal Auth Points Gate FAIL] sales portal 라우트 공통 _auth 미참조: ${rel}`);
    failed = true;
  }
  if (/\bverifyUser\b/.test(content)) {
    console.error(`[Portal Auth Points Gate FAIL] sales portal 라우트 verifyUser 직접 호출 금지: ${rel}`);
    failed = true;
  }
}

// 5. P-1-3 게이트: src/app/[lang]/portal/**, src/components/portal/**, src/lib/portal/** 에서 이메일 변경 식별자 금지
const BANNED_EMAIL_APIS = ['verifyBeforeUpdateEmail', 'updateEmail', 'applyActionCode', 'checkActionCode'];
const portalTargetFiles = allSrcFiles.filter(f => {
  const norm = f.replace(/\\/g, '/');
  return norm.includes('/portal/') && (norm.includes('src/app/') || norm.includes('src/components/') || norm.includes('src/lib/portal/'));
});
for (const file of portalTargetFiles) {
  const rel = path.relative(rootDir, file).replace(/\\/g, '/');
  const content = fs.readFileSync(file, 'utf8');
  for (const banned of BANNED_EMAIL_APIS) {
    if (new RegExp(`\\b${banned}\\b`).test(content)) {
      console.error(`[Portal Auth Points Gate FAIL] P-1-3 금지된 이메일 액션 API 발견 (${banned}): ${rel}`);
      failed = true;
    }
  }
  const authImportMatch = content.match(/import\s+(?:\{([^}]+)\}|\*\s+as\s+\w+)\s+from\s+['"]firebase\/auth['"]/);
  if (authImportMatch) {
    if (authImportMatch[0].includes('* as')) {
      console.error(`[Portal Auth Points Gate FAIL] P-1-3 firebase/auth의 import * as 사용 금지: ${rel}`);
      failed = true;
    }
    const importedNames = authImportMatch[1] ? authImportMatch[1].split(',').map(s => s.trim()) : [];
    for (const name of importedNames) {
      if (BANNED_EMAIL_APIS.includes(name)) {
        console.error(`[Portal Auth Points Gate FAIL] P-1-3 firebase/auth 금지 import (${name}): ${rel}`);
        failed = true;
      }
    }
  }
}

if (failed) {
  console.error('[Portal Auth Points Gate] 게이트 검사 실패.');
  process.exit(1);
} else {
  console.log('[Portal Auth Points Gate] PASS (모든 검사 통과)');
}
