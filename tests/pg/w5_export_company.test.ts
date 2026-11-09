import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Client } from 'pg';
import * as jose from 'jose';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import JSZip from 'jszip';
import { migrate } from '../../scripts/db/migrate.mjs';
import { setPool, closePool } from '../../src/server/db/pool';
import { seedTestData, SeedData } from './fixtures/seed';
import { POST as postCompanyExport, GET as listCompanyExports } from '../../src/app/api/v2/exports/company/route';
import { GET as getCompanyExport } from '../../src/app/api/v2/exports/company/[id]/route';
import { GET as downloadCompanyExport } from '../../src/app/api/v2/exports/company/[id]/download/route';

describe('PGR27-EXPORT: 회사 데이터 내보내기(v2 서버) 격리·마스킹·감사·만료 검증', () => {
  const testDbName = `cobil_pgtest_exp_co_${crypto.randomBytes(4).toString('hex')}`;
  const adminConfig = { host: '127.0.0.1', port: 5432, user: 'postgres' };
  const tempStorageDir = path.join(os.tmpdir(), `cobil_storage_export_${crypto.randomBytes(4).toString('hex')}`);

  let privateKey: jose.KeyLike;
  let seed: SeedData;
  let tokenAdminA: string;
  let tokenAal1A: string;
  let tokenNoPermA: string;
  let tokenAdminB: string;
  let adminClient: Client;

  beforeAll(async () => {
    process.env.OBJECT_STORE = 'local';
    process.env.OBJECT_STORE_DIR = tempStorageDir;
    await fs.mkdir(tempStorageDir, { recursive: true });

    const { publicKey, privateKey: privKey } = await jose.generateKeyPair('RS256');
    privateKey = privKey;
    process.env.AUTH_PUBLIC_KEY_PEM = await jose.exportSPKI(publicKey);
    process.env.SUPABASE_JWT_ISSUER = 'supabase-test';
    process.env.SUPABASE_JWT_AUD = 'authenticated';

    const admin = new Client({ ...adminConfig, database: 'postgres' });
    await admin.connect();
    await admin.query(`DROP DATABASE IF EXISTS ${testDbName} WITH (FORCE)`);
    await admin.query(`CREATE DATABASE ${testDbName}`);
    await admin.end();

    let retries = 3;
    while (retries > 0) {
      try {
        await migrate({ database: testDbName, pgConfig: adminConfig });
        break;
      } catch (err: any) {
        retries--;
        if (retries === 0) throw err;
        await new Promise((r) => setTimeout(r, 300));
      }
    }

    adminClient = new Client({ ...adminConfig, database: testDbName });
    await adminClient.connect();
    seed = await seedTestData(adminClient);

    setPool({
      host: '127.0.0.1',
      port: 5432,
      user: 'cobil_app',
      database: testDbName,
    });

    // 1. 관리자 토큰 (AAL2)
    tokenAdminA = await new jose.SignJWT({ email: `${seed.userAId}@example.com`, aal: 'aal2' })
      .setProtectedHeader({ alg: 'RS256' })
      .setSubject(seed.userAId)
      .setAudience('authenticated')
      .setIssuer('supabase-test')
      .setIssuedAt()
      .setExpirationTime('1h')
      .sign(privateKey);

    // 2. 관리자 AAL1 토큰 (MFA 미충족)
    tokenAal1A = await new jose.SignJWT({ email: `${seed.userAId}@example.com`, aal: 'aal1' })
      .setProtectedHeader({ alg: 'RS256' })
      .setSubject(seed.userAId)
      .setAudience('authenticated')
      .setIssuer('supabase-test')
      .setIssuedAt()
      .setExpirationTime('1h')
      .sign(privateKey);

    // 3. 일반 직원 토큰 (권한 없음)
    tokenNoPermA = await new jose.SignJWT({ email: `${seed.userNoPermId}@example.com`, aal: 'aal2' })
      .setProtectedHeader({ alg: 'RS256' })
      .setSubject(seed.userNoPermId)
      .setAudience('authenticated')
      .setIssuer('supabase-test')
      .setIssuedAt()
      .setExpirationTime('1h')
      .sign(privateKey);

    // 4. 회사 B 관리자 토큰
    tokenAdminB = await new jose.SignJWT({ email: `${seed.userBId}@example.com`, aal: 'aal2' })
      .setProtectedHeader({ alg: 'RS256' })
      .setSubject(seed.userBId)
      .setAudience('authenticated')
      .setIssuer('supabase-test')
      .setIssuedAt()
      .setExpirationTime('1h')
      .sign(privateKey);

    // 회사 B 전용 데이터 삽입 (테넌트 격리 확인용)
    await adminClient.query(
      `INSERT INTO app.item (id, company_id, sku, name, base_uom_id, status)
       VALUES ($1, $2, 'SKU_B_ISOLATED', '회사B품목', $3, 'ACTIVE')`,
      [crypto.randomUUID(), seed.companyBId, seed.uomId]
    );

    // 회사 A에 민감 열 포함 데이터 삽입 (주민번호, 계좌, secret_ref 마스킹 검증용)
    await adminClient.query(
      `INSERT INTO app.employee (
        id, company_id, employee_no, name, status, hired_on,
        resident_id_ciphertext, resident_id_hmac, resident_id_masked
      ) VALUES (
        $1, $2, 'EMP001', '홍길동', 'ACTIVE', '2025-01-01',
        $3, $4, '900101-1******'
      )`,
      [
        crypto.randomUUID(),
        seed.companyAId,
        Buffer.from('ENC_RRN_900101_1234567'),
        Buffer.from('HMAC_RRN_900101_1234567'),
      ]
    );

    await adminClient.query(
      `INSERT INTO app.bank_account (
        id, company_id, bank_code, status, masked_account,
        account_ciphertext, account_hmac
      ) VALUES (
        $1, $2, '004', 'ACTIVE', '110-***-888888',
        $3, $4
      )`,
      [
        crypto.randomUUID(),
        seed.companyAId,
        Buffer.from('ENC_ACC_110_999_888888'),
        Buffer.from('HMAC_ACC_110_999_888888'),
      ]
    );

    await adminClient.query(
      `INSERT INTO app.edi_partner (
        id, company_id, party_id, partner_code, schema_version, secret_ref
      ) VALUES (
        $1, $2, $3, 'EDI_PART_01', '1.0', 'SUPER_SECRET_EDI_REF_999'
      )`,
      [crypto.randomUUID(), seed.companyAId, seed.partyId]
    );
  });

  afterAll(async () => {
    if (adminClient) await adminClient.end();
    await closePool();
    const admin = new Client({ ...adminConfig, database: 'postgres' });
    await admin.connect();
    await admin.query(`DROP DATABASE IF EXISTS ${testDbName} WITH (FORCE)`);
    await admin.end();
    await fs.rm(tempStorageDir, { recursive: true, force: true }).catch(() => {});
  });

  function makePostReq(token: string, companyId: string, body: any, idemKey = `idem-exp-${crypto.randomUUID()}`) {
    return new Request('http://localhost/api/v2/exports/company', {
      method: 'POST',
      headers: {
        authorization: `Bearer ${token}`,
        'x-company-id': companyId,
        'idempotency-key': idemKey,
      },
      body: JSON.stringify(body),
    });
  }

  function makeGetReq(token: string, companyId: string, url: string) {
    return new Request(url, {
      method: 'GET',
      headers: {
        authorization: `Bearer ${token}`,
        'x-company-id': companyId,
      },
    });
  }

  // (a) 회사 관리자(aal2)만 내보내기 작업을 만들 수 있다 — 일반 직원 403, aal1 403, 다른 회사 id 404 + 작업 행 0
  describe('(a) 권한 및 MFA 제어', () => {
    it('일반 직원이 내보내기 작업 생성 시 403 거부', async () => {
      const res = await postCompanyExport(
        makePostReq(tokenNoPermA, seed.companyAId, { tables: ['item'] })
      );
      expect(res.status).toBe(403);
    });

    it('MFA 미충족(aal1) 토큰으로 생성 시 403 거부 (MFA_REQUIRED)', async () => {
      const res = await postCompanyExport(
        makePostReq(tokenAal1A, seed.companyAId, { tables: ['item'] })
      );
      expect(res.status).toBe(403);
      const json = await res.json();
      expect(json.error?.code).toBe('MFA_REQUIRED');
    });

    it('다른 회사 id 지정 시 404 반환 및 작업 행 0 유지', async () => {
      const nonExistentCompanyId = crypto.randomUUID();
      const res = await postCompanyExport(
        makePostReq(tokenAdminA, seed.companyAId, {
          company_id: nonExistentCompanyId,
          tables: ['item'],
        })
      );
      expect(res.status).toBe(404);

      // 다른 회사 id로 생성된 작업 행이 0인지 검증
      const checkRes = await adminClient.query(
        `SELECT count(*)::int AS count FROM app.company_export_job WHERE company_id = $1`,
        [nonExistentCompanyId]
      );
      expect(checkRes.rows[0].count).toBe(0);
    });

    it('회사 관리자(aal2)는 정상적으로 내보내기 작업 생성(201)', async () => {
      const res = await postCompanyExport(
        makePostReq(tokenAdminA, seed.companyAId, { tables: ['item', 'party'] })
      );
      expect(res.status).toBe(201);
      const body = await res.json();
      expect(body.export_job).toBeDefined();
      expect(body.export_job.company_id).toBe(seed.companyAId);
      expect(['QUEUED', 'DONE']).toContain(body.export_job.status);
    });
  });

  // (b) 같은 멱등키 재요청은 같은 작업
  describe('(b) 멱등성 보장', () => {
    it('동일한 Idempotency-Key로 재요청 시 동일한 export_job 응답', async () => {
      const idemKey = `idem-test-repeat-${crypto.randomUUID()}`;
      const payload = { tables: ['item'] };

      const res1 = await postCompanyExport(makePostReq(tokenAdminA, seed.companyAId, payload, idemKey));
      expect(res1.status).toBe(201);
      const data1 = await res1.json();

      const res2 = await postCompanyExport(makePostReq(tokenAdminA, seed.companyAId, payload, idemKey));
      expect(res2.status).toBe(201);
      const data2 = await res2.json();

      expect(data2.export_job.id).toBe(data1.export_job.id);

      // DB 상 동일 작업 레코드 1건만 존재
      const countRes = await adminClient.query(
        `SELECT count(*)::int AS count FROM app.company_export_job WHERE id = $1`,
        [data1.export_job.id]
      );
      expect(countRes.rows[0].count).toBe(1);
    });
  });

  // (c) 결과물에 다른 회사 행이 0
  // (d) 주민번호·계좌·비밀 참조(secret_ref)·토큰·비밀번호 해시 열은 빠지거나 마스킹된다
  describe('(c), (d) 테넌트 격리 및 민감 열 마스킹', () => {
    it('zip 압축 파일 내 다른 회사 데이터 0건 및 민감 열 [REDACTED] 마스킹 확인', async () => {
      const res = await postCompanyExport(
        makePostReq(tokenAdminA, seed.companyAId, {
          tables: ['item', 'employee', 'bank_account', 'edi_partner'],
        })
      );
      expect(res.status).toBe(201);
      const { export_job } = await res.json();
      const jobId = export_job.id;

      // 작업 단건 조회 확인
      const getRes = await getCompanyExport(
        makeGetReq(tokenAdminA, seed.companyAId, `http://localhost/api/v2/exports/company/${jobId}`),
        { params: Promise.resolve({ id: jobId }) }
      );
      expect(getRes.status).toBe(200);

      // 다운로드
      const dlRes = await downloadCompanyExport(
        makeGetReq(tokenAdminA, seed.companyAId, `http://localhost/api/v2/exports/company/${jobId}/download`),
        { params: Promise.resolve({ id: jobId }) }
      );
      expect(dlRes.status).toBe(200);
      expect(dlRes.headers.get('content-type')).toContain('zip');

      const buffer = Buffer.from(await dlRes.arrayBuffer());
      const zip = await JSZip.loadAsync(buffer);

      // 1. manifest.json 검증
      const manifestFile = zip.file('manifest.json');
      expect(manifestFile).not.toBeNull();
      const manifestText = await manifestFile!.async('string');
      const manifest = JSON.parse(manifestText);
      expect(manifest.companyId).toBe(seed.companyAId);
      expect(manifest.schemaVersion).toBe('0038');
      expect(manifest.generatedAtKst).toBeDefined();
      expect(Array.isArray(manifest.tables)).toBe(true);

      // 2. (c) 테넌트 격리 검증: item.csv에 회사 B 데이터 0건
      const itemCsvFile = zip.file('item.csv');
      expect(itemCsvFile).not.toBeNull();
      const itemCsv = await itemCsvFile!.async('string');
      expect(itemCsv).toContain('SKU-001');
      expect(itemCsv).not.toContain('SKU_B_ISOLATED');
      expect(itemCsv).not.toContain(seed.companyBId);

      // 3. (d) 민감 열 마스킹 검증: employee.csv 주민번호 마스킹
      const empCsvFile = zip.file('employee.csv');
      expect(empCsvFile).not.toBeNull();
      const empCsv = await empCsvFile!.async('string');
      expect(empCsv).not.toContain('ENC_RRN_900101_1234567');
      expect(empCsv).not.toContain('HMAC_RRN_900101_1234567');
      expect(empCsv).toContain('[REDACTED]');

      // 4. (d) bank_account.csv 계좌 마스킹
      const bankCsvFile = zip.file('bank_account.csv');
      expect(bankCsvFile).not.toBeNull();
      const bankCsv = await bankCsvFile!.async('string');
      expect(bankCsv).not.toContain('ENC_ACC_110_999_888888');
      expect(bankCsv).not.toContain('HMAC_ACC_110_999_888888');
      expect(bankCsv).toContain('[REDACTED]');

      // 5. (d) edi_partner.csv secret_ref 마스킹
      const ediCsvFile = zip.file('edi_partner.csv');
      expect(ediCsvFile).not.toBeNull();
      const ediCsv = await ediCsvFile!.async('string');
      expect(ediCsv).not.toContain('SUPER_SECRET_EDI_REF_999');
      expect(ediCsv).toContain('[REDACTED]');
    });
  });

  // (e) 다운로드 링크는 만료 시각이 있고 만료 뒤 410, 내려받기마다 감사 로그 1행
  describe('(e) 다운로드 만료 및 감사 로그 기록', () => {
    it('내려받기 시 감사 로그 1행 기록 및 만료 뒤 410 반환', async () => {
      const res = await postCompanyExport(
        makePostReq(tokenAdminA, seed.companyAId, { tables: ['item'] })
      );
      expect(res.status).toBe(201);
      const { export_job } = await res.json();
      const jobId = export_job.id;

      // 다운로드 전 감사 이벤트 수 확인
      const auditBeforeRes = await adminClient.query(
        `SELECT count(*)::int AS count FROM app.audit_event WHERE resource_id = $1`,
        [jobId]
      );
      const auditBefore = auditBeforeRes.rows[0].count;

      // 1회차 다운로드
      const dl1 = await downloadCompanyExport(
        makeGetReq(tokenAdminA, seed.companyAId, `http://localhost/api/v2/exports/company/${jobId}/download`),
        { params: Promise.resolve({ id: jobId }) }
      );
      expect(dl1.status).toBe(200);

      // 감사 로그 1행 추가 기록 검증
      const auditAfterRes = await adminClient.query(
        `SELECT count(*)::int AS count FROM app.audit_event WHERE resource_id = $1`,
        [jobId]
      );
      const auditAfter = auditAfterRes.rows[0].count;
      expect(auditAfter - auditBefore).toBe(1);

      // 2회차 다운로드 시 감사 로그 또 1행 추가 기록 검증
      const dl2 = await downloadCompanyExport(
        makeGetReq(tokenAdminA, seed.companyAId, `http://localhost/api/v2/exports/company/${jobId}/download`),
        { params: Promise.resolve({ id: jobId }) }
      );
      expect(dl2.status).toBe(200);

      const auditAfter2Res = await adminClient.query(
        `SELECT count(*)::int AS count FROM app.audit_event WHERE resource_id = $1`,
        [jobId]
      );
      expect(auditAfter2Res.rows[0].count - auditAfter).toBe(1);

      // 만료 시각을 과거로 변경
      await adminClient.query(
        `UPDATE app.company_export_job SET expires_at = clock_timestamp() - interval '1 hour' WHERE id = $1`,
        [jobId]
      );

      // 만료 뒤 다운로드 요청 시 410 반환
      const dlExpired = await downloadCompanyExport(
        makeGetReq(tokenAdminA, seed.companyAId, `http://localhost/api/v2/exports/company/${jobId}/download`),
        { params: Promise.resolve({ id: jobId }) }
      );
      expect(dlExpired.status).toBe(410);

      // 만료 후 단건 조회 시 상태가 EXPIRED로 갱신 및 반환됨을 확인
      const getExpiredRes = await getCompanyExport(
        makeGetReq(tokenAdminA, seed.companyAId, `http://localhost/api/v2/exports/company/${jobId}`),
        { params: Promise.resolve({ id: jobId }) }
      );
      expect(getExpiredRes.status).toBe(200);
      const expiredData = await getExpiredRes.json();
      expect(expiredData.export_job.status).toBe('EXPIRED');

      const jobDbRes = await adminClient.query(
        `SELECT status FROM app.company_export_job WHERE id = $1`,
        [jobId]
      );
      expect(jobDbRes.rows[0].status).toBe('EXPIRED');
    });
  });
});
