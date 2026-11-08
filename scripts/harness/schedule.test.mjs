import test from 'node:test';
import assert from 'node:assert';
import { scheduleGates, HEAVY_GATE_NAMES, gates } from '../harness.mjs';

test('harness scheduler 순서 결정 함수 및 의존성 검증', async (t) => {
  await t.test('기본 설정 시 무거운 게이트는 동시 1개(직렬)로만 실행된다', async () => {
    const testGates = [
      { name: 'typecheck' },
      { name: 'pg' },
      { name: 'ui' },
      { name: 'coverage' },
      { name: 'build' },
    ];

    let currentHeavy = 0;
    let maxObservedHeavy = 0;

    const runGateMock = async (gate) => {
      const isHeavy = HEAVY_GATE_NAMES.has(gate.name);
      if (isHeavy) {
        currentHeavy++;
        maxObservedHeavy = Math.max(maxObservedHeavy, currentHeavy);
      }
      await new Promise((resolve) => setTimeout(resolve, 20));
      if (isHeavy) {
        currentHeavy--;
      }
      return { name: gate.name, passed: true };
    };

    const results = await scheduleGates(testGates, runGateMock);

    assert.strictEqual(results.length, testGates.length);
    assert.strictEqual(maxObservedHeavy, 1, '기본 maxHeavyConcurrency: 1로 동시 1개만 실행되어야 함');
  });

  await t.test('무거운 게이트 순서는 빠른 실패 순(typecheck -> pg -> ui -> coverage -> build)으로 정의되어 있다', () => {
    const heavyOrderInGates = gates
      .map((g) => g.name)
      .filter((name) => HEAVY_GATE_NAMES.has(name));

    const expectedOrder = [
      'typecheck',
      'typecheck:strict',
      'pg',
      'ui',
      'coverage',
      'build',
    ];

    assert.deepStrictEqual(heavyOrderInGates, expectedOrder, '빠른 실패 순서와 정확히 일치해야 함');
  });

  await t.test('direct-fetch-ratchet 이 gates 배열에 등록되어 있다', () => {
    const found = gates.some((g) => g.name === 'direct-fetch-ratchet');
    assert.strictEqual(found, true, 'direct-fetch-ratchet 게이트가 등록되어 있어야 함');
  });

  await t.test('가벼운 게이트는 무거운 게이트 슬롯 대기에 막히지 않고 즉시 병렬 실행된다', async () => {
    const testGates = [
      { name: 'build' },
      { name: 'coverage' },
      { name: 'typecheck' },
      { name: 'lint' },
      { name: 'audit' },
    ];

    const startTimes = {};
    const baseTime = Date.now();

    const runGateMock = async (gate) => {
      startTimes[gate.name] = Date.now() - baseTime;
      const delay = HEAVY_GATE_NAMES.has(gate.name) ? 60 : 10;
      await new Promise((resolve) => setTimeout(resolve, delay));
      return { name: gate.name, passed: true };
    };

    await scheduleGates(testGates, runGateMock);

    assert.ok(startTimes.lint < 30, `가벼운 게이트(lint)가 즉시 실행되어야 함: ${startTimes.lint}ms`);
    assert.ok(startTimes.audit < 30, `가벼운 게이트(audit)가 즉시 실행되어야 함: ${startTimes.audit}ms`);
    assert.ok(startTimes['coverage'] >= 50, `2번째 heavy 게이트는 앞 heavy 완료 후 지연 시작되어야 함`);
  });

  await t.test('build 실패 시 api-smoke 는 SKIP 이 아니라 FAIL("build 실패로 실행 불가") 판정', async () => {
    const testGates = [
      { name: 'build' },
      { name: 'api-smoke' },
    ];

    let smokeServerStarted = false;
    const mockStartSmokeServer = async () => {
      smokeServerStarted = true;
      return { url: 'http://127.0.0.1:4000', stop: async () => {} };
    };

    const runGateMock = async (gate) => {
      if (gate.name === 'build') {
        return { name: 'build', passed: false, status: 'FAIL' };
      }
      return { name: gate.name, passed: true, status: 'PASS' };
    };

    const results = await scheduleGates(testGates, runGateMock, {
      startSmokeServer: mockStartSmokeServer,
    });

    const smokeResult = results.find((r) => r.name === 'api-smoke');
    assert.ok(smokeResult, 'api-smoke 결과가 존재해야 함');
    assert.strictEqual(smokeResult.status, 'FAIL');
    assert.strictEqual(smokeResult.passed, false);
    assert.strictEqual(smokeResult.skipped, false);
    assert.ok(smokeResult.stderr.includes('build 실패로 실행 불가'));
    assert.strictEqual(smokeServerStarted, false, 'build 실패 시 서버를 기동하지 않아야 함');
  });

  await t.test('build 성공 시 smoke-server 기동 후 SMOKE_BASE_URL 전달 및 종료 보장', async () => {
    const testGates = [
      { name: 'build' },
      { name: 'api-smoke' },
    ];

    let serverStopped = false;
    let receivedBaseUrl = null;

    const mockStartSmokeServer = async () => {
      return {
        url: 'http://127.0.0.1:54321',
        stop: async () => {
          serverStopped = true;
        },
      };
    };

    const runGateMock = async (gate) => {
      if (gate.name === 'build') {
        return { name: 'build', passed: true, status: 'PASS' };
      }
      if (gate.name === 'api-smoke') {
        receivedBaseUrl = gate.env?.SMOKE_BASE_URL;
        return { name: 'api-smoke', passed: true, status: 'PASS' };
      }
      return { name: gate.name, passed: true, status: 'PASS' };
    };

    const results = await scheduleGates(testGates, runGateMock, {
      startSmokeServer: mockStartSmokeServer,
    });

    const smokeResult = results.find((r) => r.name === 'api-smoke');
    assert.strictEqual(smokeResult.status, 'PASS');
    assert.strictEqual(receivedBaseUrl, 'http://127.0.0.1:54321');
    assert.strictEqual(serverStopped, true, '테스트 종료 시 서버가 반드시 정지되어야 함');
  });
});
