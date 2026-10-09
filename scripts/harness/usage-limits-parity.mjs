import fs from 'fs';
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
import { isWorktreeLane } from './lane.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '../../');

export function normalizeLimitsTable(table) {
  if (!table || typeof table !== 'object') return {};
  const res = {};
  for (const [featKey, featVal] of Object.entries(table)) {
    if (!featVal || typeof featVal !== 'object') continue;
    const ceDefault = featVal.charging_enabled ? featVal.charging_enabled.default : featVal.defaults?.charging_enabled;
    const fields = {};
    for (const [fKey, fVal] of Object.entries(featVal.fields || {})) {
      const def = 'default' in fVal ? fVal.default : featVal.defaults?.[fKey];
      fields[fKey] = [fVal.min, fVal.max, def ?? null];
    }
    res[featKey] = { charging_enabled_default: Boolean(ceDefault), fields };
  }
  return res;
}

export function compareNormalizedLimits(localNorm, targetNorm) {
  const diffs = [];
  const localKeys = Object.keys(localNorm).sort();
  const targetKeys = Object.keys(targetNorm).sort();

  for (const k of localKeys) {
    if (!(k in targetNorm)) diffs.push(`기능 누락(상대): '${k}' 가 상대 표에 없습니다.`);
  }
  for (const k of targetKeys) {
    if (!(k in localNorm)) diffs.push(`기능 누락(로컬): '${k}' 가 로컬 표에 없습니다.`);
  }

  for (const feat of localKeys.filter((k) => k in targetNorm)) {
    const lFeat = localNorm[feat];
    const tFeat = targetNorm[feat];
    if (lFeat.charging_enabled_default !== tFeat.charging_enabled_default) {
      diffs.push(`[${feat}] charging_enabled 기본값 불일치: 로컬=${lFeat.charging_enabled_default}, 상대=${tFeat.charging_enabled_default}`);
    }
    const lFields = Object.keys(lFeat.fields).sort();
    const tFields = Object.keys(tFeat.fields).sort();
    for (const f of lFields) {
      if (!(f in tFeat.fields)) diffs.push(`[${feat}] 필드 누락(상대): '${f}'`);
    }
    for (const f of tFields) {
      if (!(f in lFeat.fields)) diffs.push(`[${feat}] 필드 누락(로컬): '${f}'`);
    }
    for (const f of lFields.filter((k) => k in tFeat.fields)) {
      const lSpec = lFeat.fields[f];
      const tSpec = tFeat.fields[f];
      if (JSON.stringify(lSpec) !== JSON.stringify(tSpec)) {
        diffs.push(`[${feat}.${f}] 규격 불일치: MY-DB=${JSON.stringify(lSpec)}, COBIL-admin=${JSON.stringify(tSpec)}`);
      }
    }
  }
  return { passed: diffs.length === 0, diffs };
}

export async function verifyLimitsParity(localPath, targetPath) {
  if (!fs.existsSync(localPath)) return { passed: false, error: `로컬 파일 부재: ${localPath}`, diffs: [] };
  if (!fs.existsSync(targetPath)) return { passed: false, error: `상대 파일 부재: ${targetPath}`, diffs: [] };

  const localMod = await import(pathToFileURL(path.resolve(localPath)).href);
  const targetMod = await import(pathToFileURL(path.resolve(targetPath)).href);
  const localTable = localMod.usagePricingLimits || localMod.USAGE_PRICING_LIMITS;
  const targetTable = targetMod.USAGE_PRICING_LIMITS || targetMod.usagePricingLimits;

  if (!localTable) return { passed: false, error: '로컬 요금 한도 표 부재', diffs: [] };
  if (!targetTable) return { passed: false, error: '상대 요금 한도 표 부재', diffs: [] };

  return compareNormalizedLimits(normalizeLimitsTable(localTable), normalizeLimitsTable(targetTable));
}

export async function runSelfTest() {
  console.log('[Usage Limits Parity Self-Test] 자체 시험 시작...');
  let passedAll = true;

  // 시험 1: 같은 표 비교 -> PASS
  const sA = { waybill_issue: { charging_enabled: { default: false }, fields: { inc: { min: 0, max: 10, default: null } } } };
  const r1 = compareNormalizedLimits(normalizeLimitsTable(sA), normalizeLimitsTable(sA));
  if (r1.passed) console.log('  [PASS] 시험 1: 동일한 표 비교 -> PASS');
  else { console.error('  [FAIL] 시험 1 실패'); passedAll = false; }

  // 시험 2: 값 하나 다름 -> FAIL + 차이 감지
  const sB = { waybill_issue: { defaults: { charging_enabled: false, inc: 5 }, fields: { inc: { min: 0, max: 10 } } } };
  const r2 = compareNormalizedLimits(normalizeLimitsTable(sA), normalizeLimitsTable(sB));
  if (!r2.passed && r2.diffs.length > 0) console.log(`  [PASS] 시험 2: 값 하나 다름 -> FAIL 감지 성공 (${r2.diffs[0]})`);
  else { console.error('  [FAIL] 시험 2 실패'); passedAll = false; }

  // 시험 3: 형제 저장소 파일 없음 -> FAIL
  const r3 = await verifyLimitsParity('src/lib/usage/usagePricingLimits.ts', 'src/missing-target.ts');
  if (!r3.passed && r3.error) console.log(`  [PASS] 시험 3: 형제 파일 없음 -> FAIL 확인 (${r3.error})`);
  else { console.error('  [FAIL] 시험 3 실패'); passedAll = false; }

  if (passedAll) { console.log('[Usage Limits Parity Self-Test] 3/3 전체 자체 시험 통과'); return 0; }
  return 1;
}

async function main() {
  if (process.argv.includes('--self-test')) {
    const code = await runSelfTest();
    process.exit(code);
  }

  const localPath = process.env.USAGE_LIMITS_LOCAL || path.join(rootDir, 'src/lib/usage/usagePricingLimits.ts');
  const targetPath = process.env.USAGE_LIMITS_TARGET || path.resolve(rootDir, '../COBIL-admin/src/lib/usage/usagePricingLimits.ts');

  if (!process.env.USAGE_LIMITS_TARGET && isWorktreeLane(rootDir)) {
    console.log('[Usage Limits Parity] SKIP(레인): 워크트리에서는 사본 비교를 하지 않는다');
    process.exit(0);
  }

  if (!fs.existsSync(targetPath)) {
    if (process.env.GITHUB_ACTIONS === 'true') {
      console.log('[SKIP] CI 에는 형제 저장소 COBIL-admin 이 없다 — 로컬·pre-push 에서 검사');
      process.exit(0);
    }
    console.error(`[Usage Limits Parity] FAIL: 상대 저장소 요금 한도 파일이 존재하지 않습니다: ${targetPath}`);
    process.exit(1);
  }

  const res = await verifyLimitsParity(localPath, targetPath);
  if (res.error) { console.error(`[Usage Limits Parity] FAIL: ${res.error}`); process.exit(1); }
  if (!res.passed) {
    console.error(`[Usage Limits Parity] FAIL: 요금 한도 표 불일치 (${res.diffs.length}건):`);
    res.diffs.forEach((d) => console.error(`  - ${d}`));
    process.exit(1);
  }

  console.log('[Usage Limits Parity] PASS: MY-DB와 COBIL-admin 요금 한도 표가 완벽히 일치합니다.');
  process.exit(0);
}

main().catch((err) => { console.error('[Usage Limits Parity] Error:', err); process.exit(1); });
