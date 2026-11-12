import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createAttendanceEnv, destroyAttendanceEnv, type AttendanceEnv } from './fixtures/pgr5_attendance_fixture';
import { initKpiEnv, closeKpiEnv, type KpiEnv } from './fixtures/pgr7_kpi_env';
import { seedKpiData } from './fixtures/pgr7_kpi_seed';
import { listSelfAttendanceToday, recordSelfAttendance } from '../../src/server/hr/w4/selfAttendance';
import { getBiAnalytics } from '../../src/server/analytics/w4/bi';
import { biQuerySchema } from '../../src/server/analytics/w4/schemas';

describe('PGR65B: KST 날짜 경계 보정 시험', () => {
  let envA: AttendanceEnv;
  let event1Id: string;
  let selfEmployeeId: string;

  let envB: KpiEnv;
  const sum = async (params: any) => {
    const res = await getBiAnalytics(
      envB.db as any,
      envB.seed.companyAId,
      envB.seed.memberAId,
      null,
      biQuerySchema.parse(params)
    );
    return res.rows.reduce((a, r) => a + r.count, 0);
  };

  beforeAll(async () => {
    // 셋업 A
    envA = await createAttendanceEnv();
    await envA.admin.query("SET TIME ZONE 'UTC'");

    selfEmployeeId = crypto.randomUUID();
    await envA.admin.query(
      `INSERT INTO app.employee (id, company_id, branch_id, member_id, employee_no, name, hired_on, status)
       VALUES ($1, $2, $3, $4, $5, '본인직원', '2020-01-01', 'ACTIVE')`,
      [selfEmployeeId, envA.seed.companyAId, envA.seed.branchAId, envA.seed.memberAId, 'EMP_KST_A']
    );

    const eventRes = await envA.admin.query<{ id: string }>(
      `INSERT INTO app.attendance_event (company_id, branch_id, employee_id, event_type, occurred_at, source, idempotency_key)
       VALUES ($1, $2, $3, 'CLOCK_IN', (date_trunc('day', now() AT TIME ZONE 'Asia/Seoul') + interval '1 second') AT TIME ZONE 'Asia/Seoul', 'MOBILE', $4)
       RETURNING id`,
      [envA.seed.companyAId, envA.seed.branchAId, selfEmployeeId, crypto.randomUUID()]
    );
    event1Id = eventRes.rows[0].id;

    // 셋업 B
    envB = await initKpiEnv();
    await seedKpiData(envB.db, envB.seed);
    await envB.db.query("SET TIME ZONE 'UTC'");
  });

  afterAll(async () => {
    await destroyAttendanceEnv(envA);
    await closeKpiEnv(envB);
  });

  it('K1 SQL 식: UTC 세션에서 고친 식은 true, 옛 식은 false', async () => {
    const res = await envA.admin.query<{ fixed: boolean; legacy: boolean }>(
      `SELECT
        ((now() AT TIME ZONE 'Asia/Seoul')::date::timestamp AT TIME ZONE 'Asia/Seoul') = (to_char(now() AT TIME ZONE 'Asia/Seoul', 'YYYY-MM-DD') || ' 00:00:00+09')::timestamptz AS fixed,
        ((now() AT TIME ZONE 'Asia/Seoul')::date AT TIME ZONE 'Asia/Seoul') = (to_char(now() AT TIME ZONE 'Asia/Seoul', 'YYYY-MM-DD') || ' 00:00:00+09')::timestamptz AS legacy`
    );
    expect(res.rows[0].fixed).toBe(true);
    expect(res.rows[0].legacy).toBe(false);
  });

  it('K2 오늘 목록(selfAttendance.ts:100-101)', async () => {
    const res = await listSelfAttendanceToday({
      client: envA.admin,
      companyId: envA.seed.companyAId,
      memberId: envA.seed.memberAId,
    } as any);
    const eventIds = res.events.map((e) => e.id);
    expect(eventIds).toContain(event1Id);
  });

  it('K3 중복 출근(selfAttendance.ts:46)', async () => {
    await expect(
      recordSelfAttendance({
        client: envA.admin,
        companyId: envA.seed.companyAId,
        memberId: envA.seed.memberAId,
        branchId: envA.seed.branchAId,
        input: { event_type: 'CLOCK_IN' },
        idempotencyKey: crypto.randomUUID(),
      } as any)
    ).rejects.toMatchObject({
      status: 409,
      code: 'ALREADY_CLOCKED_IN',
    });
  });

  it('K4 시작 경계(bi.ts:94)', async () => {
    await envB.db.query(
      `UPDATE app.sales_order SET created_at = '2026-03-10 00:00:01+09' WHERE company_id = $1`,
      [envB.seed.companyAId]
    );
    const all = await sum({ dimension: 'status', metric: 'order_count' });
    expect(all).toBeGreaterThan(0);
    const filtered = await sum({
      dimension: 'status',
      metric: 'order_count',
      start_date: '2026-03-10',
      end_date: '2026-03-10',
    });
    expect(filtered).toBe(all);
  });

  it('K5 끝 경계(bi.ts:95)', async () => {
    await envB.db.query(
      `UPDATE app.sales_order SET created_at = '2026-03-11 00:00:01+09' WHERE company_id = $1`,
      [envB.seed.companyAId]
    );
    const filtered = await sum({
      dimension: 'status',
      metric: 'order_count',
      start_date: '2026-03-10',
      end_date: '2026-03-10',
    });
    expect(filtered).toBe(0);
  });

  it('K6 원문: 옛 날짜 변환 식이 0건', () => {
    const rootDir = path.resolve(__dirname, '../../');
    const f1 = fs.readFileSync(path.join(rootDir, 'src/server/hr/w4/selfAttendance.ts'), 'utf8');
    const f2 = fs.readFileSync(path.join(rootDir, 'src/server/analytics/w4/bi.ts'), 'utf8');

    for (const content of [f1, f2]) {
      expect(/::date\s+AT TIME ZONE/.test(content)).toBe(false);
      expect(/\+ 1\)\s+AT TIME ZONE/.test(content)).toBe(false);
    }
  });
});
