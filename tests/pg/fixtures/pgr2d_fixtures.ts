import http from 'node:http';
import { AddressInfo } from 'node:net';
import crypto from 'node:crypto';
import { Client } from 'pg';
import { migrate } from '../../../scripts/db/migrate.mjs';
import { setPool, closePool } from '../../../src/server/db/pool';
import { seedTestData, SeedData } from './seed';

export interface RecordedRequest {
  method?: string;
  url?: string;
  headers: http.IncomingHttpHeaders;
  body: string;
  json?: any;
}

export interface FakeServerHandle {
  url: string;
  requests: RecordedRequest[];
  setHandler: (handler: (req: http.IncomingMessage, res: http.ServerResponse, body: string) => void) => void;
  close: () => Promise<void>;
}

export async function createFakeServer(): Promise<FakeServerHandle> {
  const requests: RecordedRequest[] = [];
  let customHandler: ((req: http.IncomingMessage, res: http.ServerResponse, body: string) => void) | null = null;

  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
    });
    req.on('end', () => {
      let parsedJson: any;
      try {
        parsedJson = JSON.parse(body);
      } catch {
        parsedJson = undefined;
      }
      requests.push({
        method: req.method,
        url: req.url,
        headers: req.headers,
        body,
        json: parsedJson,
      });

      if (customHandler) {
        customHandler(req, res, body);
      } else {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: true }));
      }
    });
  });

  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve());
  });

  const address = server.address() as AddressInfo;
  const url = `http://127.0.0.1:${address.port}`;

  return {
    url,
    requests,
    setHandler: (h) => {
      customHandler = h;
    },
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

export interface PgTestContext {
  testDbName: string;
  adminConfig: { host: string; port: number; user: string };
  seed: SeedData;
  cleanup: () => Promise<void>;
}

export async function createTestDatabase(): Promise<PgTestContext> {
  const adminConfig = { host: '127.0.0.1', port: 5432, user: 'postgres' };

  for (let attempt = 1; attempt <= 2; attempt++) {
    const testDbName = `cobil_pgtest_rt_${crypto.randomBytes(4).toString('hex')}`;
    const admin = new Client({ ...adminConfig, database: 'postgres' });
    await admin.connect();
    await admin.query(`DROP DATABASE IF EXISTS ${testDbName} WITH (FORCE)`);
    await admin.query(`CREATE DATABASE ${testDbName}`);
    await admin.end();

    try {
      await migrate({ database: testDbName, pgConfig: adminConfig });

      const seeder = new Client({ ...adminConfig, database: testDbName });
      await seeder.connect();
      const seed = await seedTestData(seeder);
      await seeder.end();

      setPool({
        host: '127.0.0.1',
        port: 5432,
        user: 'cobil_app',
        database: testDbName,
      });

      return {
        testDbName,
        adminConfig,
        seed,
        cleanup: async () => {
          await closePool();
          const adm = new Client({ ...adminConfig, database: 'postgres' });
          await adm.connect();
          await adm.query(`DROP DATABASE IF EXISTS ${testDbName} WITH (FORCE)`);
          await adm.end();
        },
      };
    } catch (err: any) {
      const adm = new Client({ ...adminConfig, database: 'postgres' });
      await adm.connect();
      await adm.query(`DROP DATABASE IF EXISTS ${testDbName} WITH (FORCE)`);
      await adm.end();

      if (attempt === 2 || !String(err.message).includes('tuple concurrently updated')) {
        throw err;
      }
      await new Promise((r) => setTimeout(r, 200));
    }
  }

  throw new Error('createTestDatabase failed after retry');
}
