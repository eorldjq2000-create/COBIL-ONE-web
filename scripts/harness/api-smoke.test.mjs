import test from 'node:test';
import assert from 'node:assert';
import http from 'node:http';
import {
  isHurlInstalled,
  isServerUp,
  runHurl,
  run,
} from './api-smoke.mjs';

test('api-smoke 단위 및 동작 검증', async (t) => {
  await t.test('isHurlInstalled()는 환경 내 hurl 설치 상태를 정확히 반환한다', () => {
    const installed = isHurlInstalled();
    assert.strictEqual(typeof installed, 'boolean');
  });

  await t.test('isServerUp()은 미구동 서버에 대해 false를 반환한다', async () => {
    const result = await isServerUp('http://127.0.0.1:49999', 500);
    assert.strictEqual(result, false);
  });

  await t.test('isServerUp()은 구동 중인 서버에 대해 true를 반환한다', async () => {
    const server = http.createServer((req, res) => {
      if (req.url === '/api/health') {
        res.writeHead(200);
        res.end('ok');
      } else {
        res.writeHead(404);
        res.end();
      }
    });

    const port = await new Promise((resolve) => {
      server.listen(0, '127.0.0.1', () => resolve(server.address().port));
    });

    try {
      const result = await isServerUp(`http://127.0.0.1:${port}`, 1000);
      assert.strictEqual(result, true);
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  await t.test('SMOKE_BASE_URL 이 지정되었으나 서버가 죽어있으면 1(FAIL)을 반환한다', async () => {
    const oldEnv = process.env.SMOKE_BASE_URL;
    try {
      process.env.SMOKE_BASE_URL = 'http://127.0.0.1:49998';
      const exitCode = await run();
      assert.strictEqual(exitCode, 1, '지정된 서버 미응답 시 FAIL(1)이어야 함');
    } finally {
      if (oldEnv) process.env.SMOKE_BASE_URL = oldEnv;
      else delete process.env.SMOKE_BASE_URL;
    }
  });

  await t.test('SMOKE_BASE_URL 이 없으면 0(SKIP)을 반환한다', async () => {
    const oldEnv = process.env.SMOKE_BASE_URL;
    try {
      delete process.env.SMOKE_BASE_URL;
      const exitCode = await run();
      assert.strictEqual(exitCode, 0, '기본 미구동 상태에서는 SKIP(0)이어야 함');
    } finally {
      if (oldEnv) process.env.SMOKE_BASE_URL = oldEnv;
      else delete process.env.SMOKE_BASE_URL;
    }
  });
});
