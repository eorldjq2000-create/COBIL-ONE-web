// 은퇴 2026-11-08: Postgres 재구성(ADR D1)으로 대상 없음
import fs from 'fs';
import path from 'path';
import os from 'os';
import { fileURLToPath } from 'url';
import { isWorktreeLane } from './lane.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '../../');

export function cleanRules(content) {
  return content
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => line.replace(/\/\/.*$/, '').trim())
    .filter((line) => line.length > 0);
}

export function compareRulesContent(localContent, targetContent) {
  const localLines = cleanRules(localContent);
  const targetLines = cleanRules(targetContent);
  const max = Math.max(localLines.length, targetLines.length);
  const diffs = [];

  for (let i = 0; i < max; i++) {
    const local = localLines[i];
    const target = targetLines[i];
    if (local !== target) {
      diffs.push({
        line: i + 1,
        local: local ?? '<EOF>',
        target: target ?? '<EOF>',
      });
    }
  }

  return {
    passed: diffs.length === 0,
    diffs,
    localCount: localLines.length,
    targetCount: targetLines.length,
  };
}

export function verifyRulesParity(localPath, targetPath) {
  if (!fs.existsSync(localPath)) {
    return {
      passed: false,
      error: `로컬 규칙 파일이 존재하지 않습니다: ${localPath}`,
    };
  }
  if (!fs.existsSync(targetPath)) {
    return {
      passed: false,
      error: `상대 저장소 규칙 파일이 존재하지 않습니다: ${targetPath}`,
    };
  }

  const localContent = fs.readFileSync(localPath, 'utf8');
  const targetContent = fs.readFileSync(targetPath, 'utf8');
  return compareRulesContent(localContent, targetContent);
}

function runSelfTest() {
  console.log('[Rules Parity Self-Test] 자체 시험 실행 시작...');
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rules-parity-test-'));
  let passedAll = true;

  try {
    // 시험 1: 두 내용이 코드부 동일 (주석만 다름) -> PASS
    const s1Local = 'match /doc {\n  // comment A\n  allow read: if true;\n}\n';
    const s1Target = 'match /doc {\n  // comment B\n  allow read: if true;\n}\n';
    const r1 = compareRulesContent(s1Local, s1Target);
    if (r1.passed) {
      console.log('  [PASS] 시험 1: 두 내용이 코드부 동일(주석만 다름) -> PASS');
    } else {
      console.error('  [FAIL] 시험 1 실패: 동일한 코드부가 불일치로 판정됨');
      passedAll = false;
    }

    // 시험 2: 한쪽 코드 한 줄이 다름 -> FAIL + 그 줄 출력
    const s2Local = 'match /doc {\n  allow read: if true;\n}\n';
    const s2Target = 'match /doc {\n  allow read: if false;\n}\n';
    const r2 = compareRulesContent(s2Local, s2Target);
    if (!r2.passed && r2.diffs.length > 0) {
      console.log('  [PASS] 시험 2: 한쪽 코드 한 줄이 다름 -> FAIL 감지 성공');
      console.log(`    차이 줄 (${r2.diffs[0].line}번째 줄):`);
      console.log(`      MY-DB       : "${r2.diffs[0].local}"`);
      console.log(`      COBIL-admin : "${r2.diffs[0].target}"`);
    } else {
      console.error('  [FAIL] 시험 2 실패: 다른 코드부가 감지되지 않음');
      passedAll = false;
    }

    // 시험 3: 상대 파일 없음 -> FAIL (SKIP 아님)
    const localFile = path.join(tempDir, 'local.rules');
    const nonExistentFile = path.join(tempDir, 'missing.rules');
    fs.writeFileSync(localFile, 'match /doc { allow read: if true; }');
    const r3 = verifyRulesParity(localFile, nonExistentFile);
    if (!r3.passed && r3.error) {
      console.log(`  [PASS] 시험 3: 상대 파일 없음 -> FAIL 확인: ${r3.error}`);
    } else {
      console.error('  [FAIL] 시험 3 실패: 상대 파일 부재가 FAIL 처리되지 않음');
      passedAll = false;
    }

    // 시험 4: 빈 줄·CRLF 만 다름 -> PASS
    const s4Local = '\r\n\r\nmatch /doc {\r\n\r\n  allow read: if true;\r\n}\r\n';
    const s4Target = 'match /doc {\n  allow read: if true;\n}\n';
    const r4 = compareRulesContent(s4Local, s4Target);
    if (r4.passed) {
      console.log('  [PASS] 시험 4: 빈 줄·CRLF 만 다름 -> PASS');
    } else {
      console.error('  [FAIL] 시험 4 실패: 빈 줄/CRLF 차이가 불일치로 판정됨');
      passedAll = false;
    }
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }

  if (passedAll) {
    console.log('[Rules Parity Self-Test] 전체 자체 시험 통과 (4/4 PASS)');
    process.exit(0);
  } else {
    console.error('[Rules Parity Self-Test] 일부 자체 시험 실패');
    process.exit(1);
  }
}

function main() {
  const isSelfTest = process.argv.includes('--self-test');
  if (isSelfTest) {
    runSelfTest();
    return;
  }

  if (!process.env.RULES_PARITY_TARGET) {
    const rootRulesPath = process.env.RULES_PARITY_LOCAL || path.join(rootDir, 'firestore.rules');
    const adminRulesPath = path.join(rootDir, 'apps/admin/firestore.rules');

    if (!fs.existsSync(rootRulesPath)) {
      console.error(`[Rules Parity] FAIL: 루트 firestore.rules 가 존재하지 않습니다: ${rootRulesPath}`);
      process.exit(1);
    }

    if (fs.existsSync(adminRulesPath)) {
      console.error('[Rules Parity] FAIL: apps/admin/firestore.rules 가 존재합니다. 단일 원본(root firestore.rules) 원칙 위반입니다 (apps/admin 사본 삭제 필요).');
      process.exit(1);
    }

    console.log('[Rules Parity] PASS: firestore.rules 가 루트에 단일 원본으로 존재하며 apps/admin 사본이 없습니다.');
    process.exit(0);
  }

  const localRulesPath = process.env.RULES_PARITY_LOCAL || path.join(rootDir, 'firestore.rules');
  const targetRulesPath = process.env.RULES_PARITY_TARGET || path.resolve(rootDir, '../COBIL-admin/firestore.rules');

  if (!process.env.RULES_PARITY_TARGET && isWorktreeLane(rootDir)) {
    console.log('[Rules Parity] SKIP(레인): 워크트리에서는 사본 비교를 하지 않는다 — main 에서 실제 실행');
    process.exit(0);
  }

  if (!fs.existsSync(targetRulesPath)) {
    if (process.env.GITHUB_ACTIONS === 'true') {
      console.log('[SKIP] CI 에는 형제 저장소 COBIL-admin 이 없다 — 로컬·pre-push 에서 검사');
      process.exit(0);
    }
    console.error(`[Rules Parity] FAIL: 상대 저장소 규칙 파일이 존재하지 않습니다: ${targetRulesPath}`);
    process.exit(1);
  }

  const result = verifyRulesParity(localRulesPath, targetRulesPath);

  if (result.error) {
    console.error(`[Rules Parity] FAIL: ${result.error}`);
    process.exit(1);
  }

  if (!result.passed) {
    console.error(`[Rules Parity] FAIL: firestore.rules 두 사본의 코드부가 일치하지 않습니다 (${result.diffs.length}곳 불일치).`);
    console.error(`  - MY-DB (로컬): ${result.localCount}줄`);
    console.error(`  - COBIL-admin (상대): ${result.targetCount}줄`);
    console.error('[Rules Parity] 차이 발생 줄 목록:');
    result.diffs.slice(0, 10).forEach((d) => {
      console.error(`  [줄 ${d.line}]`);
      console.error(`    MY-DB       : ${d.local}`);
      console.error(`    COBIL-admin : ${d.target}`);
    });
    if (result.diffs.length > 10) {
      console.error(`  ... 외 ${result.diffs.length - 10}곳 생략`);
    }
    process.exit(1);
  }

  console.log(`[Rules Parity] PASS: firestore.rules 두 사본이 일치합니다. (코드부 ${result.localCount}줄)`);
  process.exit(0);
}

main();
