---
intent: "PGR123-PRODSTART: ① 생산 시작 버튼이 항상 실패한다 — src/hooks/production/orders/useProductionOrderActions.ts:159 가 범용 전이(src/app/api/v2/r/[resource]/[id]/transition/route.ts)에 { action, status } 를 보내는데 전이 본문은 { from, to } 만 받는다(400). 자원 표(src/server/resources/domains/production_planning_order.ts:29~31)는 PLANNED→RELEASED→IN_PROGRESS 라 화면(계획 상태 행에만 시작 버튼)이 한 번에 시작할 간선도 없다. ② 범용 전이 IN_PROGRESS→COMPLETED 는 전용 완료 경로(src/server/production/w4/execution.ts:30 completeProduction — 산출 확인·기간 마감 검사)를 건너뛰고 상태만 바꾼다(PGR121 과 같은 구멍). 자원 표에 PLANNED→IN_PROGRESS 를 더하고 IN_PROGRESS→COMPLETED 를 빼며, 화면 요청 본문을 { from: 'PLANNED', to: 'IN_PROGRESS' } 로 고친다"
risk: medium
base: c7096abf
owns:
  - src/server/resources/domains/production_planning_order.ts
  - src/hooks/production/orders/useProductionOrderActions.ts
  - tests/pg/pgr3_4_registry.test.ts
  - src/hooks/production/orders/useProductionOrderActions.start.test.ts
  - tests/pg/pgr123_production_start.test.ts
  - PLAN.md
  - REPORT.md
owns_source: "클로드 조사(rebuild/pgr35-all c7096abf). handleStatusChange(useProductionOrderActions.ts:149~174)의 호출부는 src/components/production/frames/sub/OrderList.tsx:161·:187 과 src/components/production/orders/ProductionOrderWarehouseGroup.tsx:133·:141 이다 — 시작 버튼은 둘 다 문자 그대로 'PLANNED' 를 넘기고, 'IN_PROGRESS' 는 :150 에서 전용 완료(handleProductionComplete)로 간다. 그래서 화면 파일은 고치지 않는다. 생산오더의 RELEASED 상태에 딸린 서버 동작은 없다(src/server/production grep 'RELEASED' 는 forecastMps.ts:56·recommendation.ts:28 의 다른 표와 equipment.ts:65 정비오더뿐). 전용 완료 mutableOrder(execution.ts:23~28)는 IN_PROGRESS 만 받으므로 IN_PROGRESS 로 가는 간선은 남는다. 범용 전이로 생산오더를 COMPLETED 로 보내는 시험은 없다(tests/pg grep — pgr3_4_flow_prod.test.ts:33 은 PLANNED→COMPLETED 를 거부 사례로 쓰고, w4_n_* 는 SQL 로 상태를 넣는다). 전이 표를 읽는 시험은 tests/pg/pgr3_4_registry.test.ts:152~176(ⓕ, 지도 9절 '생산오더' 줄과 비교) 뿐이다. 지도 예외 EXTRA_EDGES(:27)는 절 번호 단위라 9절에 넣으면 BOM·원가런 비교까지 바뀌므로 표 단위 예외 상수를 새로 둔다(PGR121 의 pgr3_2·pgr3_3 EDGE_EXCEPTIONS 와 같은 방식). 오류 본문은 { error: { code, message } } 라(src/lib/v2/client.errors.test.ts:18) :166 의 new Error(err.error) 는 '[object Object]' 를 띄운다. 멱등 키(statusIdemRef, :160~163)는 그대로 둔다 — 서명에 본문이 들어가므로 새 본문은 새 키를 쓴다"
tests_checked:
  - "tests/pg/pgr3_4_flow_prod.test.ts 는 PLANNED>RELEASED 와 거부 PLANNED>COMPLETED 만 쓰므로 수정 없이 통과해야 한다"
  - "tests/pg/w4_n_execution.test.ts·w4_n_atomicity.test.ts 는 전용 완료 경로만 쓰므로 수정 없이 통과해야 한다"
  - "tests/pg/pgr3_4_registry.test.ts:162 는 §3 의 표 단위 예외가 들어가야 통과한다"
verify: npx tsc --noEmit -p . && npx vitest run src/hooks/production/orders/useProductionOrderActions.start.test.ts && npx vitest run -c vitest.pg.config.mts tests/pg/pgr123_production_start.test.ts tests/pg/pgr3_4_registry.test.ts tests/pg/pgr3_4_flow_prod.test.ts tests/pg/w4_n_execution.test.ts tests/pg/w4_n_atomicity.test.ts && node scripts/harness/line-guard.mjs && node scripts/harness/test-collection-guard.mjs && node scripts/harness/lint-flat.mjs
attempt: 1
open:
  - none
---

# PGR123-PRODSTART — 생산 시작 요청 본문 고치기, 범용 완료 간선 빼기

이 계약의 커밋 명령: `git commit -m "PGR123-PRODSTART: 생산 시작 요청을 from/to 본문으로 고치고, 생산오더 범용 전이에 PLANNED>IN_PROGRESS 를 더하며 IN_PROGRESS>COMPLETED 를 뺌"`

## 할 일 (순서대로, 글자 그대로)

### §1 실패하는 시험 먼저
새 파일 두 개를 아래 내용 그대로 만든다(한 글자도 바꾸지 마라). 만든 뒤 아래 두 명령을 포그라운드로 돌려 실패하는 시험 이름과 실패한 단언(expected/received)을 REPORT.md 의 "## 고치기 전" 절에 적는다.
- `npx vitest run src/hooks/production/orders/useProductionOrderActions.start.test.ts` — 기대: 2개 모두 실패(본문이 옛 형식, 오류 알림이 '[object Object]').
- `npx vitest run -c vitest.pg.config.mts tests/pg/pgr123_production_start.test.ts` — 기대: 2개 모두 실패(표가 옛 값, PLANNED>IN_PROGRESS 가 400).

**src/hooks/production/orders/useProductionOrderActions.start.test.ts**
```ts
// @vitest-environment jsdom
import { renderHook, act } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { toast } from 'sonner';
import { useProductionOrderActions } from './useProductionOrderActions';

const apiFetch = vi.fn();
const loadAll = vi.fn(async () => {});
const props = () => ({
  appUser: { company_code: 'C1' },
  boms: [],
  warehouses: [],
  apiFetch,
  loadAll,
  orderForm: {},
  setOrderForm: vi.fn(),
  setShowOrderForm: vi.fn(),
  setShowOrderMoveModal: vi.fn(),
  orderIdempotencyKey: 'order-key',
});

describe('PGR123 생산 시작 요청', () => {
  beforeEach(() => {
    apiFetch.mockReset();
    loadAll.mockClear();
    vi.mocked(toast.error).mockClear();
  });

  it('계획 상태 오더의 시작은 범용 전이에 from PLANNED·to IN_PROGRESS 를 보낸다', async () => {
    apiFetch.mockResolvedValue({ ok: true, json: async () => ({ status: 'IN_PROGRESS' }) });
    const { result } = renderHook(() => useProductionOrderActions(props() as any));
    await act(async () => {
      await result.current.handleStatusChange({ id: 'o-1' }, 'PLANNED');
    });
    expect(apiFetch).toHaveBeenCalledTimes(1);
    const [path, init] = apiFetch.mock.calls[0];
    expect(path).toBe('/api/v2/r/production-orders/o-1/transition');
    expect(JSON.parse(init.body)).toEqual({ from: 'PLANNED', to: 'IN_PROGRESS' });
    expect(init.headers['Idempotency-Key']).toEqual(expect.any(String));
    expect(loadAll).toHaveBeenCalledTimes(1);
  });

  it('서버가 거절하면 오류 본문의 message 를 알린다', async () => {
    apiFetch.mockResolvedValue({
      ok: false,
      json: async () => ({ error: { code: 'TRANSITION_NOT_ALLOWED', message: '허용되지 않은 상태 전이입니다' } }),
    });
    const { result } = renderHook(() => useProductionOrderActions(props() as any));
    await act(async () => {
      await result.current.handleStatusChange({ id: 'o-2' }, 'PLANNED');
    });
    expect(toast.error).toHaveBeenCalledWith('허용되지 않은 상태 전이입니다');
    expect(loadAll).not.toHaveBeenCalled();
  });
});
```

**tests/pg/pgr123_production_start.test.ts**
```ts
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { cleanupTestDb, makeReq } from './fixtures/pgr3_0_fixture';
import { initPlanEnv, readRow, PlanEnv } from './fixtures/pgr3_4_seed';
import { makeTokens, Tokens } from './fixtures/pgr3_4_flow';
import { POST as createResource } from '../../src/app/api/v2/r/[resource]/route';
import { POST as transitionResource } from '../../src/app/api/v2/r/[resource]/[id]/transition/route';
import { getResource } from '../../src/server/resources';

// PGR123: 화면의 생산 시작은 계획 상태에서 한 번에 IN_PROGRESS 로 간다. 완료는 전용 경로
// (/api/v2/production/[id]/complete)만 — 범용 전이로 COMPLETED 가 되면 산출 확인을 건너뛴다.
const params = (resource: string, id?: string) => ({
  params: Promise.resolve(id ? { resource, id } : { resource }),
});

describe('PGR123 생산오더 시작·범용 완료 금지', () => {
  let env: PlanEnv;
  let t: Tokens;
  const move = (id: string, from: string, to: string) =>
    transitionResource(
      makeReq({
        method: 'POST', url: `/api/v2/r/production-orders/${id}/transition`, token: t.tokenA,
        companyId: env.seed.companyAId, body: { from, to },
      }),
      params('production-orders', id)
    );

  beforeAll(async () => {
    env = await initPlanEnv('pgr123');
    t = await makeTokens(env);
  }, 120_000);
  afterAll(async () => {
    await cleanupTestDb(env?.testDbName);
  });

  it('생산오더 범용 전이 표가 정해진 값이다', () => {
    expect(getResource('production-orders')?.transitions).toEqual({
      PLANNED: ['RELEASED', 'IN_PROGRESS'],
      RELEASED: ['IN_PROGRESS'],
      IN_PROGRESS: ['CANCELLED'],
    });
  });

  it('계획 상태 오더는 바로 IN_PROGRESS 가 되고, 범용 전이로 COMPLETED 는 거부된다', async () => {
    const created = await createResource(
      makeReq({
        method: 'POST', url: '/api/v2/r/production-orders', token: t.tokenA, companyId: env.seed.companyAId,
        body: {
          item_id: env.seed.itemId,
          bom_id: env.bomId,
          routing_id: env.routingId,
          planned_quantity: '10',
          due_date: '2026-12-31',
        },
      }),
      params('production-orders')
    );
    expect(created.status).toBe(201);
    const id = (await created.json()).id as string;

    const start = await move(id, 'PLANNED', 'IN_PROGRESS');
    expect(start.status).toBe(200);
    expect((await start.json()).status).toBe('IN_PROGRESS');
    expect((await readRow(env.testDbName, 'production_order', id)).status).toBe('IN_PROGRESS');

    const done = await move(id, 'IN_PROGRESS', 'COMPLETED');
    expect(done.status).toBe(400);
    expect((await done.json()).error?.code).toBe('TRANSITION_NOT_ALLOWED');
    expect((await readRow(env.testDbName, 'production_order', id)).status).toBe('IN_PROGRESS');
  });
});
```

### §2 자원 표와 훅 (바꿀 줄만, 나머지는 그대로)
줄 번호는 base c7096abf 기준이다. 각 항목은 "파일:줄 의 찾을 줄 → 바꿀 줄" 이다.

1. src/server/resources/domains/production_planning_order.ts:29 `    PLANNED: ['RELEASED'],` → `    PLANNED: ['RELEASED', 'IN_PROGRESS'],`
2. src/server/resources/domains/production_planning_order.ts:31 `    IN_PROGRESS: ['COMPLETED', 'CANCELLED'],` → `    IN_PROGRESS: ['CANCELLED'],` (:30 `    RELEASED: ['IN_PROGRESS'],` 와 :28 `  ...stateful('PLANNED', {` 는 그대로)
3. src/hooks/production/orders/useProductionOrderActions.ts:159 `      const body = JSON.stringify({ action: 'start', status: 'IN_PROGRESS' });` → `      const body = JSON.stringify({ from: 'PLANNED', to: 'IN_PROGRESS' });`
4. src/hooks/production/orders/useProductionOrderActions.ts:166 `      if (!res.ok) { const err = await res.json().catch(() => ({})); throw new Error(err.error || '상태 변경 실패'); }` → `      if (!res.ok) { const err = await res.json().catch(() => ({})); throw new Error(err.error?.message || '상태 변경 실패'); }`

### §3 등록 시험의 표 단위 예외 (tests/pg/pgr3_4_registry.test.ts 이 두 곳만)
- :27 `const EXTRA_EDGES: Record<number, string[]> = { 11: ['RUNNING>FAILED', 'FAILED>RUNNING'] };` 줄은 그대로 두고, 그 바로 아래에 아래 네 줄을 넣는다:
```ts
// 표 단위 예외(값은 정렬된 전체 간선): PGR123 이 생산오더에 PLANNED>IN_PROGRESS 를 더하고 범용 IN_PROGRESS>COMPLETED 를 뺐다(완료는 전용 경로만).
const TABLE_EDGES: Record<string, string[]> = {
  production_order: ['IN_PROGRESS>CANCELLED', 'PLANNED>IN_PROGRESS', 'PLANNED>RELEASED', 'RELEASED>IN_PROGRESS'],
};
```
- :162 `          expect([...resEdges(byTable.get(t)!.transitions)].sort(), t).toEqual([...want].sort());` → `          expect([...resEdges(byTable.get(t)!.transitions)].sort(), t).toEqual([...(TABLE_EDGES[t] ?? want)].sort());`

이 파일의 그 밖의 줄(특히 :158 want 계산, :159 크기 단언, :166~176 상태·초기값 단언)은 바꾸지 마라.

### §4 verify 를 포그라운드로 돌려 exit 0 확인 후 커밋
verify 를 백그라운드로 띄우지 마라. exit 0 이면:
`git add src/server/resources/domains/production_planning_order.ts src/hooks/production/orders/useProductionOrderActions.ts tests/pg/pgr3_4_registry.test.ts src/hooks/production/orders/useProductionOrderActions.start.test.ts tests/pg/pgr123_production_start.test.ts`
그 다음 맨 위 "이 계약의 커밋 명령" 줄을 그대로 실행한다. REPORT.md 에 "## 고친 뒤" 절을 덧붙여 verify 출력 마지막 25줄과 새 시험 두 파일의 통과 수(2/2, 2/2 기대)를 적는다. REPORT.md 는 커밋하지 마라.

## 허용
- §1 새 시험 두 파일, §2 의 네 줄 바꿈, §3 의 예외 상수와 한 줄, verify 실행, 커밋, REPORT.md 작성.

## 금지
- 시험 내용 바꾸기 금지 — §1 새 시험과 §3 에 적힌 곳 밖에서 기대값·단언(toBe·toEqual·toContain)을 고치거나 지우거나 skip 하지 마라. 고친 뒤에도 실패하면 출력을 REPORT.md 에 적고 멈춘다.
- src/app/api/v2/r/[resource]/[id]/transition/route.ts:73~81 의 400 TRANSITION_NOT_ALLOWED 분기와 전이 본문 검사(TransitionSchema) 수정 금지 — action·status 본문을 받게 서버를 넓히지 마라. src/server/resources/sql.ts·types.ts 수정 금지.
- src/server/production/w4/execution.ts:23~28 mutableOrder 와 :30 completeProduction 수정 금지. src/server/resources/domains/production_planning_zod.ts:45 stateful 수정 금지. production_planning_order.ts 의 cancellable·editableStatuses·initialStatus 와 §2 에 없는 간선은 바꾸지 마라.
- src/components/production/frames/sub/OrderList.tsx:161 과 src/components/production/orders/ProductionOrderWarehouseGroup.tsx:133 등 화면 파일 수정 금지. useProductionOrderActions.ts:150~154 의 IN_PROGRESS → handleProductionComplete 분기와 :160~163 멱등 키 처리 수정 금지.
- docs/design/pg-rebuild/01_domain_map.md:88 지도 줄 수정 금지(예외는 §3 상수로만 둔다). tests/pg/pgr3_4_flow_prod.test.ts:33 등 §3 에 없는 기존 시험 수정 금지. 마이그레이션 추가 금지. --no-verify 금지. owns 밖 파일 수정 금지.
