import test from 'node:test';
import assert from 'node:assert';
import { scheduleGates, HEAVY_GATE_NAMES } from '../harness.mjs';

test('harness scheduler 순서 결정 함수 검증', async (t) => {
  await t.test('무거운 게이트(heavy gates)는 동시에 3개 이상 돌지 않는다 (동시 2개 상한 준수)', async () => {
    const testGates = [
      { name: 'lint' },
      { name: 'typecheck' },
      { name: 'typecheck:strict' },
      { name: 'i18n' },
      { name: 'coverage' },
      { name: 'build' },
      { name: 'pg' },
      { name: 'ui' },
      { name: 'secret' },
    ];

    let currentHeavy = 0;
    let maxObservedHeavy = 0;

    const runGateMock = async (gate) => {
      const isHeavy = HEAVY_GATE_NAMES.has(gate.name);
      if (isHeavy) {
        currentHeavy++;
        if (currentHeavy > maxObservedHeavy) {
          maxObservedHeavy = currentHeavy;
        }
        assert.ok(
          currentHeavy <= 2,
          `무거운 게이트는 동시에 최대 2개까지만 실행되어야 합니다. 현재 동시 실행 수: ${currentHeavy} (게이트: ${gate.name})`
        );
      }

      // 비동기 작업 시뮬레이션
      await new Promise((resolve) => setTimeout(resolve, 30));

      if (isHeavy) {
        currentHeavy--;
      }

      return { name: gate.name, passed: true };
    };

    const results = await scheduleGates(testGates, runGateMock, { maxHeavyConcurrency: 2 });

    assert.strictEqual(results.length, testGates.length, '모든 게이트 결과가 반환되어야 함');
    assert.ok(maxObservedHeavy <= 2, `무거운 게이트가 3개 이상 동시에 돌지 않아야 함 (관측된 최대치: ${maxObservedHeavy})`);
    assert.strictEqual(maxObservedHeavy, 2, '2개의 무거운 게이트가 병렬로 처리되었어야 함');
  });

  await t.test('가벼운 게이트는 무거운 게이트 슬롯 대기에 막히지 않고 즉시 병렬 실행된다', async () => {
    const testGates = [
      { name: 'build' }, // heavy
      { name: 'coverage' }, // heavy
      { name: 'typecheck' }, // heavy (슬롯 부족으로 대기해야 함)
      { name: 'lint' }, // light
      { name: 'audit' }, // light
    ];

    const startTimes = {};
    const baseTime = Date.now();

    const runGateMock = async (gate) => {
      startTimes[gate.name] = Date.now() - baseTime;
      // heavy 게이트는 오래 걸림
      const delay = HEAVY_GATE_NAMES.has(gate.name) ? 60 : 10;
      await new Promise((resolve) => setTimeout(resolve, delay));
      return { name: gate.name, passed: true };
    };

    await scheduleGates(testGates, runGateMock, { maxHeavyConcurrency: 2 });

    // lint와 audit은 시작하자마자(거의 0ms 부근) 바로 실행되어야 함
    assert.ok(startTimes.lint < 30, `가벼운 게이트(lint)가 즉시 실행되어야 함: ${startTimes.lint}ms`);
    assert.ok(startTimes.audit < 30, `가벼운 게이트(audit)가 즉시 실행되어야 함: ${startTimes.audit}ms`);
    // 3번째 heavy 게이트인 typecheck는 앞선 2개 heavy 중 하나가 끝난 후에 시작되어야 함
    assert.ok(startTimes['typecheck'] >= 40, `3번째 heavy 게이트(typecheck)는 슬롯 확보 후 지연 시작되어야 함: ${startTimes['typecheck']}ms`);
  });

  await t.test('maxHeavyConcurrency = 1 설정 시 무거운 게이트는 한 번에 하나씩만 실행된다', async () => {
    const testGates = [
      { name: 'coverage' },
      { name: 'build' },
      { name: 'pg' },
    ];

    let currentHeavy = 0;
    let maxObservedHeavy = 0;

    const runGateMock = async (gate) => {
      currentHeavy++;
      maxObservedHeavy = Math.max(maxObservedHeavy, currentHeavy);
      await new Promise((resolve) => setTimeout(resolve, 20));
      currentHeavy--;
      return { name: gate.name, passed: true };
    };

    await scheduleGates(testGates, runGateMock, { maxHeavyConcurrency: 1 });

    assert.strictEqual(maxObservedHeavy, 1, 'maxHeavyConcurrency: 1 일 때 무거운 게이트는 정확히 1개씩만 실행되어야 함');
  });
});
