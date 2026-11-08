// 은퇴 2026-11-08: Postgres 재구성(ADR D1)으로 대상 없음
import fs from 'fs';
import path from 'path';
import os from 'os';
import { fileURLToPath } from 'url';
import { isWorktreeLane } from './lane.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '../../');

const strCmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

export const normalizeIndex = (idx) => ({
  collectionGroup: idx.collectionGroup,
  queryScope: idx.queryScope || 'COLLECTION',
  fields: (idx.fields || []).map((f) => ({
    fieldPath: f.fieldPath,
    ...(f.order && { order: f.order }),
    ...(f.arrayConfig && { arrayConfig: f.arrayConfig }),
  })),
});

export const normalizeOverride = (ov) => ({
  collectionGroup: ov.collectionGroup,
  fieldPath: ov.fieldPath,
  indexes: (ov.indexes || []).map((idx) => ({
    ...(idx.order && { order: idx.order }),
    ...(idx.arrayConfig && { arrayConfig: idx.arrayConfig }),
    ...(idx.queryScope && { queryScope: idx.queryScope }),
  })),
});

export function sortIndexes(indexes) {
  return [...indexes].map(normalizeIndex).sort((a, b) => {
    if (a.collectionGroup !== b.collectionGroup) return strCmp(a.collectionGroup, b.collectionGroup);
    const af = JSON.stringify(a.fields);
    const bf = JSON.stringify(b.fields);
    return af !== bf ? strCmp(af, bf) : strCmp(a.queryScope, b.queryScope);
  });
}

export function sortOverrides(overrides) {
  return [...overrides].map(normalizeOverride).sort((a, b) => {
    if (a.collectionGroup !== b.collectionGroup) return strCmp(a.collectionGroup, b.collectionGroup);
    return strCmp(a.fieldPath, b.fieldPath);
  });
}

export function compareIndexesContent(localContent, targetContent) {
  let localJson;
  let targetJson;
  try {
    localJson = JSON.parse(localContent);
  } catch (e) {
    return { passed: false, error: `로컬 JSON 파싱 실패: ${e.message}` };
  }
  try {
    targetJson = JSON.parse(targetContent);
  } catch (e) {
    return { passed: false, error: `상대 저장소 JSON 파싱 실패: ${e.message}` };
  }

  const localIdx = sortIndexes(localJson.indexes || []);
  const targetIdx = sortIndexes(targetJson.indexes || []);
  const localOv = sortOverrides(localJson.fieldOverrides || []);
  const targetOv = sortOverrides(targetJson.fieldOverrides || []);
  const diffs = [];

  for (let i = 0; i < Math.max(localIdx.length, targetIdx.length); i++) {
    const lStr = localIdx[i] ? JSON.stringify(localIdx[i]) : '<EOF>';
    const tStr = targetIdx[i] ? JSON.stringify(targetIdx[i]) : '<EOF>';
    if (lStr !== tStr) diffs.push({ type: 'index', index: i + 1, local: lStr, target: tStr });
  }

  for (let i = 0; i < Math.max(localOv.length, targetOv.length); i++) {
    const lStr = localOv[i] ? JSON.stringify(localOv[i]) : '<EOF>';
    const tStr = targetOv[i] ? JSON.stringify(targetOv[i]) : '<EOF>';
    if (lStr !== tStr) diffs.push({ type: 'fieldOverride', index: i + 1, local: lStr, target: tStr });
  }

  return {
    passed: diffs.length === 0,
    diffs,
    localIndexCount: localIdx.length,
    targetIndexCount: targetIdx.length,
    localOverrideCount: localOv.length,
    targetOverrideCount: targetOv.length,
  };
}

export function verifyIndexesParity(localPath, targetPath) {
  if (!fs.existsSync(localPath)) return { passed: false, error: `로컬 인덱스 파일 부재: ${localPath}` };
  if (!fs.existsSync(targetPath)) return { passed: false, error: `상대 저장소 인덱스 파일 부재: ${targetPath}` };
  return compareIndexesContent(fs.readFileSync(localPath, 'utf8'), fs.readFileSync(targetPath, 'utf8'));
}

function runSelfTest() {
  console.log('[Indexes Parity Self-Test] 자체 시험 실행 시작...');
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'indexes-parity-test-'));
  let passedAll = true;

  try {
    const s1A = JSON.stringify({ indexes: [{ collectionGroup: 'AuditLogs', queryScope: 'COLLECTION', fields: [{ fieldPath: 'level', order: 'ASCENDING' }] }], fieldOverrides: [] });
    const s1B = JSON.stringify({ indexes: [{ collectionGroup: 'AuditLogs', queryScope: 'COLLECTION', fields: [{ fieldPath: 'level', order: 'ASCENDING' }] }], fieldOverrides: [] });
    if (compareIndexesContent(s1A, s1B).passed) {
      console.log('  [PASS] 시험 1: 같은 내용 -> PASS');
    } else {
      console.error('  [FAIL] 시험 1 실패: 동일한 내용이 불일치로 판정됨');
      passedAll = false;
    }

    const s2A = JSON.stringify({ indexes: [{ collectionGroup: 'A', queryScope: 'COLLECTION', fields: [{ fieldPath: 'x', order: 'ASCENDING' }] }, { collectionGroup: 'B', queryScope: 'COLLECTION', fields: [{ fieldPath: 'y', order: 'ASCENDING' }] }] });
    const s2B = JSON.stringify({ indexes: [{ collectionGroup: 'A', queryScope: 'COLLECTION', fields: [{ fieldPath: 'x', order: 'ASCENDING' }] }] });
    if (!compareIndexesContent(s2A, s2B).passed) {
      console.log('  [PASS] 시험 2: 인덱스 1개 추가 -> FAIL 감지 성공');
    } else {
      console.error('  [FAIL] 시험 2 실패: 인덱스 추가 차이가 감지되지 않음');
      passedAll = false;
    }

    const s3A = JSON.stringify({ indexes: [{ collectionGroup: 'A', queryScope: 'COLLECTION', fields: [{ fieldPath: 'x', order: 'ASCENDING' }, { fieldPath: 'y', order: 'ASCENDING' }] }] });
    const s3B = JSON.stringify({ indexes: [{ collectionGroup: 'A', queryScope: 'COLLECTION', fields: [{ fieldPath: 'y', order: 'ASCENDING' }, { fieldPath: 'x', order: 'ASCENDING' }] }] });
    if (!compareIndexesContent(s3A, s3B).passed) {
      console.log('  [PASS] 시험 3: 필드 순서만 다름 -> FAIL 감지 성공');
    } else {
      console.error('  [FAIL] 시험 3 실패: 필드 순서 차이가 감지되지 않음');
      passedAll = false;
    }

    const s4A = '{\n  "indexes": [{\n    "queryScope": "COLLECTION", "collectionGroup": "AuditLogs", "fields": [{"order": "ASCENDING", "fieldPath": "level"}]\n  }]\n}';
    const s4B = '{"indexes":[{"collectionGroup":"AuditLogs","fields":[{"fieldPath":"level","order":"ASCENDING"}],"queryScope":"COLLECTION"}]}';
    if (compareIndexesContent(s4A, s4B).passed) {
      console.log('  [PASS] 시험 4: 키 순서·들여쓰기만 다름 -> PASS');
    } else {
      console.error('  [FAIL] 시험 4 실패: 키 순서/들여쓰기 차이가 불일치로 판정됨');
      passedAll = false;
    }

    const localFile = path.join(tempDir, 'local.json');
    const nonExistent = path.join(tempDir, 'missing.json');
    fs.writeFileSync(localFile, s1A);
    const r5 = verifyIndexesParity(localFile, nonExistent);
    if (!r5.passed && r5.error) {
      console.log(`  [PASS] 시험 5: 상대 파일 없음 -> FAIL 확인: ${r5.error}`);
    } else {
      console.error('  [FAIL] 시험 5 실패: 상대 파일 부재가 FAIL 처리되지 않음');
      passedAll = false;
    }
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }

  if (passedAll) {
    console.log('[Indexes Parity Self-Test] 전체 자체 시험 통과 (5/5 PASS)');
    process.exit(0);
  } else {
    console.error('[Indexes Parity Self-Test] 일부 자체 시험 실패');
    process.exit(1);
  }
}

function main() {
  if (process.argv.includes('--self-test')) {
    runSelfTest();
    return;
  }
  if (!process.env.INDEXES_PARITY_TARGET) {
    const rootPath = process.env.INDEXES_PARITY_LOCAL || path.join(rootDir, 'firestore.indexes.json');
    const adminPath = path.join(rootDir, 'apps/admin/firestore.indexes.json');

    if (!fs.existsSync(rootPath)) {
      console.error(`[Indexes Parity] FAIL: 루트 firestore.indexes.json 이 존재하지 않습니다: ${rootPath}`);
      process.exit(1);
    }

    if (fs.existsSync(adminPath)) {
      console.error('[Indexes Parity] FAIL: apps/admin/firestore.indexes.json 이 존재합니다. 단일 원본(root firestore.indexes.json) 원칙 위반입니다 (apps/admin 사본 삭제 필요).');
      process.exit(1);
    }

    console.log('[Indexes Parity] PASS: firestore.indexes.json 이 루트에 단일 원본으로 존재하며 apps/admin 사본이 없습니다.');
    process.exit(0);
  }

  const currentDir = path.basename(rootDir);
  const targetDir = currentDir === 'MY-DB' ? 'COBIL-admin' : 'MY-DB';
  const localPath = process.env.INDEXES_PARITY_LOCAL || path.join(rootDir, 'firestore.indexes.json');
  const targetPath = process.env.INDEXES_PARITY_TARGET || path.resolve(rootDir, `../${targetDir}/firestore.indexes.json`);

  if (!process.env.INDEXES_PARITY_TARGET && isWorktreeLane(rootDir)) {
    console.log('[Indexes Parity] SKIP(레인): 워크트리에서는 사본 비교를 하지 않는다 — main 에서 실제 실행');
    process.exit(0);
  }

  if (!fs.existsSync(targetPath)) {
    if (process.env.GITHUB_ACTIONS === 'true') {
      console.log('[SKIP] CI 에는 형제 저장소 COBIL-admin 이 없다 — 로컬·pre-push 에서 검사');
      process.exit(0);
    }
    console.error(`[Indexes Parity] FAIL: 상대 저장소 인덱스 파일 부재: ${targetPath}`);
    process.exit(1);
  }

  const result = verifyIndexesParity(localPath, targetPath);

  if (result.error) {
    console.error(`[Indexes Parity] FAIL: ${result.error}`);
    process.exit(1);
  }
  if (!result.passed) {
    console.error(`[Indexes Parity] FAIL: firestore.indexes.json 두 사본이 일치하지 않습니다 (${result.diffs.length}곳 불일치).`);
    console.error(`  - ${currentDir} (로컬): 인덱스 ${result.localIndexCount}개, 오버라이드 ${result.localOverrideCount}개`);
    console.error(`  - ${targetDir} (상대): 인덱스 ${result.targetIndexCount}개, 오버라이드 ${result.targetOverrideCount}개`);
    result.diffs.slice(0, 10).forEach((d) => console.error(`  [${d.type} #${d.index}] ${currentDir}: ${d.local} vs ${targetDir}: ${d.target}`));
    process.exit(1);
  }
  console.log(`[Indexes Parity] PASS: firestore.indexes.json 두 사본이 일치합니다. (인덱스 ${result.localIndexCount}개, 오버라이드 ${result.localOverrideCount}개)`);
  process.exit(0);
}

main();
