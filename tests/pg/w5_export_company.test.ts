import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Client } from 'pg';
import * as jose from 'jose';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import JSZip from 'jszip';
import { migrate } from '../../scripts/db/migrate.mjs';
import { setPool, closePool, getPool } from '../../src/server/db/pool';
import { withRequest } from '../../src/server/db/withRequest';
import { seedTestData, SeedData } from './fixtures/seed';
import { POST as postCompanyExport, GET as listCompanyExports } from '../../src/app/api/v2/exports/company/route';
import { GET as getCompanyExport } from '../../src/app/api/v2/exports/company/[id]/route';
import { GET as downloadCompanyExport } from '../../src/app/api/v2/exports/company/[id]/download/route';
import { dumpTablesToZip } from '../../src/server/export/tableExporter';
import { processCompanyExport } from '../../src/server/export/companyExportService';

describe('PGR27-EXPORT: 회사 데이터 내보내기(v2 서버) 격리·마스킹·감사·만료 검증 (attempt 2)', () => {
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

      const countRes = await adminClient.query(
        `SELECT count(*)::int AS count FROM app.company_export_job WHERE id = $1`,
        [data1.export_job.id]
      );
      expect(countRes.rows[0].count).toBe(1);
    });
  });

  // (c) 결과물에 다른 회사 행이 0
  // (d) 주민번호·계좌·비밀 참조(secret_ref)·토큰·비밀번호 해시 열은 빠지거나 마스킹된다
  // (보정 5) 정규식에 걸리지 않는 이름의 민감 열을 등록부에만 추가한 픽스처로 마스킹 확인
  // (보정 7) 누락 표 기록: company_id 열이 없어 빠진 표 목록을 manifest.json 의 excluded_tables 로
  describe('(c), (d) 테넌트 격리 및 민감 열 마스킹 / 보정 5, 7', () => {
    it('zip 내 타사 데이터 0건, 민감 열 마스킹 및 등록부 기준 마스킹, excluded_tables 확인', async () => {
      // 보정 5: 정규식에 걸리지 않는 열(item.name)을 등록부에 추가
      await adminClient.query(`SELECT app.register_audit_redaction_column('item', 'name')`);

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

      // 보정 2 스트리밍 단언: ReadableStream 응답 객체
      expect(dlRes.body).toBeDefined();
      expect(typeof (dlRes.body as any)?.getReader).toBe('function');

      const arrayBuffer = await dlRes.arrayBuffer();
      const buffer = Buffer.from(arrayBuffer);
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

      // 보정 7: 누락 표(company_id 없는 표) 목록이 excluded_tables로 기록되었는지 확인
      expect(Array.isArray(manifest.excluded_tables)).toBe(true);
      expect(manifest.excluded_tables.length).toBeGreaterThan(0);
      expect(manifest.excluded_tables).toContain('company'); // company 테이블은 company_id 열이 없음

      // 2. (c) 테넌트 격리 검증: item.csv에 회사 B 데이터 0건
      const itemCsvFile = zip.file('item.csv');
      expect(itemCsvFile).not.toBeNull();
      const itemCsv = await itemCsvFile!.async('string');
      expect(itemCsv).toContain('SKU-001');
      expect(itemCsv).not.toContain('SKU_B_ISOLATED');
      expect(itemCsv).not.toContain(seed.companyBId);

      // 보정 5 검증: 정규식에 걸리지 않지만 등록부에 추가된 'name' 열이 [REDACTED] 처리됨
      // (기존 품목명 '기본 품목'이 노출되지 않고 [REDACTED]로 치환)
      expect(itemCsv).not.toContain('기본 품목');
      expect(itemCsv).toContain('[REDACTED]');

      // 3. (d) employee.csv 주민번호 마스킹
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
  // (보정 6) 명시적 다운로드 감사: 다운로드마다 audit 이벤트를 명시적으로 넣는다. 시험은 그 이벤트 종류(EXPORT_DOWNLOAD)로 센다.
  describe('(e) 다운로드 만료 및 명시적 감사 로그 기록 / 보정 6', () => {
    it('내려받기 시 EXPORT_DOWNLOAD 감사 로그 1행 명시적 기록 및 만료 뒤 410 반환', async () => {
      const res = await postCompanyExport(
        makePostReq(tokenAdminA, seed.companyAId, { tables: ['item'] })
      );
      expect(res.status).toBe(201);
      const { export_job } = await res.json();
      const jobId = export_job.id;

      // 1. 다운로드 전 EXPORT_DOWNLOAD 감사 이벤트 수 확인: 0건
      const auditBeforeRes = await adminClient.query(
        `SELECT count(*)::int AS count FROM app.audit_event
         WHERE resource_id = $1 AND action = 'EXPORT_DOWNLOAD'`,
        [jobId]
      );
      expect(auditBeforeRes.rows[0].count).toBe(0);

      // 2. 1회차 다운로드
      const dl1 = await downloadCompanyExport(
        makeGetReq(tokenAdminA, seed.companyAId, `http://localhost/api/v2/exports/company/${jobId}/download`),
        { params: Promise.resolve({ id: jobId }) }
      );
      expect(dl1.status).toBe(200);

      // EXPORT_DOWNLOAD 감사 로그 1행 명시적 기록 검증
      const auditAfter1Res = await adminClient.query(
        `SELECT count(*)::int AS count FROM app.audit_event
         WHERE resource_id = $1 AND action = 'EXPORT_DOWNLOAD'`,
        [jobId]
      );
      expect(auditAfter1Res.rows[0].count).toBe(1);

      // 3. 2회차 다운로드
      const dl2 = await downloadCompanyExport(
        makeGetReq(tokenAdminA, seed.companyAId, `http://localhost/api/v2/exports/company/${jobId}/download`),
        { params: Promise.resolve({ id: jobId }) }
      );
      expect(dl2.status).toBe(200);

      // EXPORT_DOWNLOAD 감사 로그 2행 검증
      const auditAfter2Res = await adminClient.query(
        `SELECT count(*)::int AS count FROM app.audit_event
         WHERE resource_id = $1 AND action = 'EXPORT_DOWNLOAD'`,
        [jobId]
      );
      expect(auditAfter2Res.rows[0].count).toBe(2);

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
    });
  });

  // 보정 1: 정렬·페이지 keyset pagination 검증
  describe('보정 1: keyset 페이지네이션 (페이지 크기 < 행 수)', () => {
    it('페이지 크기 2, 행 5개에서 CSV 행 수 = DB 행 수, id 중복 0 검증', async () => {
      // 회사 A에 5개의 추가 아이템 삽입
      const insertedIds: string[] = [];
      for (let i = 1; i <= 5; i++) {
        const id = crypto.randomUUID();
        insertedIds.push(id);
        await adminClient.query(
          `INSERT INTO app.item (id, company_id, sku, name, base_uom_id, status)
           VALUES ($1, $2, $3, $4, $5, 'ACTIVE')`,
          [id, seed.companyAId, `KEYSET_SKU_${i}_${id.slice(0, 6)}`, `품목_${i}`, seed.uomId]
        );
      }

      await withRequest({ user_id: seed.userAId, companyId: seed.companyAId }, async (client) => {
        // DB 상 회사 A의 전체 아이템 행 수 조회
        const dbCountRes = await client.query(
          `SELECT count(*)::int AS count FROM app.item WHERE company_id = $1`,
          [seed.companyAId]
        );
        const totalDbRows = dbCountRes.rows[0].count;
        expect(totalDbRows).toBeGreaterThanOrEqual(5);

        // pageSize를 2로 지정하여 덤프 수행
        const { zip, manifestTables, totalRows } = await dumpTablesToZip(
          client,
          seed.companyAId,
          ['item'],
          { pageSize: 2 }
        );

        expect(totalRows).toBe(totalDbRows);
        expect(manifestTables[0].rowCount).toBe(totalDbRows);

        const zipBuffer = await zip.generateAsync({ type: 'nodebuffer' });
        const loadedZip = await JSZip.loadAsync(zipBuffer);
        const csvContent = await loadedZip.file('item.csv')!.async('string');
        const lines = csvContent.trim().split('\n');

        // 첫 번째 줄은 헤더, 나머지는 데이터 줄
        const header = lines[0].split(',');
        const idColIndex = header.indexOf('id');
        expect(idColIndex).toBeGreaterThanOrEqual(0);

        const dataLines = lines.slice(1);
        expect(dataLines.length).toBe(totalDbRows);

        // id 중복 0 검증
        const extractedIds = dataLines.map((line) => line.split(',')[idColIndex]);
        const uniqueIds = new Set(extractedIds);
        expect(uniqueIds.size).toBe(dataLines.length);

        // 삽입했던 5개 아이템의 id가 모두 포함되어 있는지 확인
        for (const id of insertedIds) {
          expect(uniqueIds.has(id)).toBe(true);
        }
      });
    });
  });

  // 보정 3: 실패 기록 및 error_code 검증
  describe('보정 3: 내보내기 실패 시 상태 FAILED 및 고정 코드 EXPORT_FAILED 기록', () => {
    it('표 읽기 중 오류 발생 시 상태 FAILED 및 error_message EXPORT_FAILED 기록 후 rethrow', async () => {
      const failJobId = crypto.randomUUID();
      await adminClient.query(
        `INSERT INTO app.company_export_job (
          id, company_id, requested_by, scope, status, format, created_at, updated_at
        ) VALUES ($1, $2, $3, $4, 'QUEUED', 'CSV_ZIP', clock_timestamp(), clock_timestamp())`,
        [failJobId, seed.companyAId, seed.userAId, JSON.stringify({ tables: ['item'] })]
      );

      // 표 하나 읽기에서 오류를 내기 위해 cobil_app의 item 테이블 SELECT 권한을 일시 박탈
      await adminClient.query('REVOKE SELECT ON app.item FROM cobil_app');

      let thrownError: any = null;
      const client = await getPool().connect();
      try {
        await client.query('BEGIN');
        await client.query('SELECT app.begin_request($1, $2)', [seed.userAId, seed.companyAId]);
        try {
          await processCompanyExport(client, failJobId, seed.companyAId);
        } catch (err) {
          thrownError = err;
        }
        await client.query('COMMIT');
      } finally {
        client.release();
        // 권한 복구
        await adminClient.query('GRANT SELECT ON app.item TO cobil_app');
      }

      expect(thrownError).not.toBeNull();

      // DB에서 상태 및 error_message 확인
      const checkRes = await adminClient.query(
        `SELECT status, error_message FROM app.company_export_job WHERE id = $1`,
        [failJobId]
      );
      expect(checkRes.rows[0].status).toBe('FAILED');
      // 고정 코드 EXPORT_FAILED (원문 메시지 노출 금지)
      expect(checkRes.rows[0].error_message).toBe('EXPORT_FAILED');
    });
  });

  // 보정 4: 등록부 권한 원복 검증
  describe('보정 4: cobil_app의 audit_redaction_registry 직접 접근 차단 및 함수 경유 검증', () => {
    it('cobil_app으로 등록부 표 직접 select 시 권한 오류(42501), 헬퍼 함수는 정상 실행', async () => {
      const client = await getPool().connect();
      try {
        let directSelectError: any = null;
        try {
          await client.query('SELECT * FROM app.audit_redaction_registry LIMIT 1');
        } catch (err) {
          directSelectError = err;
        }
        // cobil_app은 표에 직접 권한이 없으므로 42501 권한 거부 발생
        expect(directSelectError).not.toBeNull();
        expect(directSelectError.code).toBe('42501');

        // Security Definer 함수인 get_audit_redaction_registry()로는 정상 조회 가능
        const helperRes = await client.query('SELECT * FROM app.get_audit_redaction_registry() LIMIT 5');
        expect(helperRes.rows.length).toBeGreaterThan(0);
      } finally {
        client.release();
      }
    });
  });
});
