import test from 'node:test';
import assert from 'node:assert';
import { findUncollected, judge, normalizePath, isTargetTestFile } from './test-collection-guard.mjs';

test('test-collection-guard pure unit tests', async (t) => {
  await t.test('(a) findUncollected: 수집 목록에 없는 파일만 돌려준다 (\\와 /, 드라이브 문자 대소문자 정규화)', () => {
    const all = [
      'src/a.test.ts',
      'src\\b.test.tsx',
      'A:/project/tests/c.spec.ts',
      'a:\\project\\tests\\d.spec.tsx',
    ];
    const collected = [
      'src\\a.test.ts',
      'src/b.test.tsx',
      'a:\\project\\tests\\c.spec.ts',
    ];
    const uncollected = findUncollected(all, collected);
    assert.strictEqual(uncollected.length, 1);
    assert.strictEqual(normalizePath(uncollected[0]), 'a:/project/tests/d.spec.tsx');
  });

  await t.test('(d) findUncollected: .test.mjs, .test.js 등 스크립트 시험은 대상에서 제외 (.test.ts/tsx, .spec.ts/tsx 만)', () => {
    const all = [
      'scripts/harness/guard.test.mjs',
      'scripts/smoke.test.js',
      'tests/unit.test.ts',
    ];
    const collected = [];
    const uncollected = findUncollected(all, collected);
    assert.deepStrictEqual(uncollected, ['tests/unit.test.ts']);
  });

  await t.test('(e) isTargetTestFile & findUncollected: .agents/ 및 node_modules 경로는 대상에서 제외', () => {
    assert.strictEqual(isTargetTestFile('.agents/skills/test.test.ts'), false);
    assert.strictEqual(isTargetTestFile('./.agents/test.spec.tsx'), false);
    assert.strictEqual(isTargetTestFile('node_modules/pkg/test.test.ts'), false);
    assert.strictEqual(isTargetTestFile('google-flow-mcp/node_modules/zod/test.test.ts'), false);
    assert.strictEqual(isTargetTestFile('src/valid.test.ts'), true);

    const all = [
      '.agents/skills/guard.test.ts',
      'sub/node_modules/pkg/foo.test.ts',
      'node_modules/lib/bar.test.tsx',
      'src/real.test.ts',
    ];
    const collected = [];
    const uncollected = findUncollected(all, collected);
    assert.deepStrictEqual(uncollected, ['src/real.test.ts']);
  });

  await t.test('(b) judge: 기준선에 있는 파일은 통과, 새 미수집 파일이 있으면 실패 및 메시지에 경로 포함', () => {
    const baseline = [
      'tests/legacy-1.test.ts',
      'tests/legacy-2.test.ts',
    ];

    // Case 1: All uncollected are in baseline -> PASS
    const resPass = judge(['tests/legacy-1.test.ts'], baseline);
    assert.strictEqual(resPass.passed, true);

    // Case 2: New uncollected file not in baseline -> FAIL with path in message
    const resFail = judge(['tests/legacy-1.test.ts', 'tests/ui/new.test.tsx'], baseline);
    assert.strictEqual(resFail.passed, false);
    assert.ok(resFail.newUncollected.includes('tests/ui/new.test.tsx'));
    assert.ok(resFail.message.includes('tests/ui/new.test.tsx'));
  });

  await t.test('(c) judge: 기준선 파일이 수집/삭제되어 줄어들면 통과 및 "기준선에서 빼라" 안내', () => {
    const baseline = [
      'tests/legacy-1.test.ts',
      'tests/legacy-2.test.ts',
    ];
    // legacy-2 is now collected (so uncollected only has legacy-1)
    const res = judge(['tests/legacy-1.test.ts'], baseline);
    assert.strictEqual(res.passed, true);
    assert.strictEqual(res.canLower, true);
    assert.ok(res.message.includes('기준선에서 빼라'));
    assert.ok(res.removedBaseline.includes('tests/legacy-2.test.ts'));
  });
});
