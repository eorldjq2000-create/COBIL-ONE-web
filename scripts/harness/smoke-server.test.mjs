import test from 'node:test';
import assert from 'node:assert';
import http from 'node:http';
import {
  findAvailablePort,
  waitForReady,
  startSmokeServer,
  stopSmokeServer,
} from './smoke-server.mjs';

test('smoke-server 포트 선택 및 수명 주기 검증', async (t) => {
  await t.test('findAvailablePort()는 사용 가능한 유효한 포트 번호를 반환한다', async () => {
    const port1 = await findAvailablePort();
    assert.ok(typeof port1 === 'number' && port1 > 1024, `포트 번호 유효성 확인: ${port1}`);

    const port2 = await findAvailablePort();
    assert.ok(typeof port2 === 'number' && port2 > 1024, `포트 번호 유효성 확인: ${port2}`);
  });

  await t.test('특정 포트가 이미 점유 중이면 다음 빈 포트를 탐색한다', async () => {
    const dummyServer = http.createServer((req, res) => res.end('occupied'));
    const basePort = await new Promise((resolve, reject) => {
      dummyServer.listen(0, '127.0.0.1', () => {
        resolve(dummyServer.address().port);
      });
      dummyServer.on('error', reject);
    });

    try {
      const resolvedPort = await findAvailablePort(basePort, '127.0.0.1');
      assert.notStrictEqual(resolvedPort, basePort, '점유된 포트와 달라야 함');
      assert.ok(resolvedPort > basePort, '점유된 포트 이후의 포트를 선택해야 함');
    } finally {
      await new Promise((resolve) => dummyServer.close(resolve));
    }
  });

  await t.test('가상 서버 기동 -> 준비 신호 확인 -> 종료 보장 검증', async () => {
    const freePort = await findAvailablePort();

    // Node 인라인 스크립트로 동작하는 미니 HTTP 서버
    const serverScript = `
      const http = require('http');
      const port = Number(process.env.PORT);
      const s = http.createServer((req, res) => {
        if (req.url === '/api/health') {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ status: 'ok' }));
        } else {
          res.writeHead(404);
          res.end();
        }
      });
      s.listen(port, '127.0.0.1');
    `;

    const controller = await startSmokeServer({
      port: freePort,
      command: process.execPath,
      args: ['-e', serverScript],
      timeoutMs: 5000,
    });

    assert.strictEqual(controller.port, freePort);
    assert.ok(controller.pid, '프로세스 PID가 존재해야 함');

    // 서버가 정상 응답하는지 확인
    const res = await fetch(`${controller.url}/api/health`);
    assert.strictEqual(res.status, 200);
    const body = await res.json();
    assert.strictEqual(body.status, 'ok');

    // 서버 종료 보장 확인
    await controller.stop();

    // 종료 후 연결 시도 시 실패해야 함
    let connectFailed = false;
    try {
      const controllerAbort = new AbortController();
      const id = setTimeout(() => controllerAbort.abort(), 1000);
      await fetch(`${controller.url}/api/health`, { signal: controllerAbort.signal });
      clearTimeout(id);
    } catch {
      connectFailed = true;
    }
    assert.ok(connectFailed, '서버 종료 후 연결이 거부되어야 함');

    // stop 재호출 시 오류 없이 멱등하게 종료되어야 함
    await assert.doesNotReject(async () => {
      await controller.stop();
    });
  });

  await t.test('기동 실패 시 즉시 거부되고 자원이 정리된다', async () => {
    const freePort = await findAvailablePort();

    // 즉시 에러 종료하는 스크립트
    const failScript = `process.exit(1);`;

    await assert.rejects(
      async () => {
        await startSmokeServer({
          port: freePort,
          command: process.execPath,
          args: ['-e', failScript],
          timeoutMs: 3000,
        });
      },
      /조기 종료/
    );
  });
});
