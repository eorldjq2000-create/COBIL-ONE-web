# REPORT PGR9-INT3

## 1. 바꾼 단언 (전 / 후)

### `tests/pg/pgr3_7_approval_flow.test.ts`
- **전**:
```ts
const ok = await api.transition('approval-instances', { token: tokenA, companyId: co, id: instanceId, body: { from: 'DRAFT', to: 'IN_PROGRESS' } });
expect(ok.status).toBe(200);
expect(ok.body.status).toBe('IN_PROGRESS');
```
- **후**:
```ts
const denied = await api.transition('approval-instances', { token: tokenA, companyId: co, id: instanceId, body: { from: 'DRAFT', to: 'IN_PROGRESS' } });
expect(denied.status).toBe(400);
expect(denied.body.error.code).toBe('TRANSITION_NOT_ALLOWED');

const unchanged = await api.get('approval-instances', { token: tokenA, companyId: co, id: instanceId });
expect(unchanged.status).toBe(200);
expect(unchanged.body.status).toBe('DRAFT');
```

### `tests/pg/pgr3_7_registry.test.ts`
- **전**:
```ts
expect([...actual].sort()).toEqual([...mapEdges()].sort());
for (const d of hrapprovalResources.filter((x) => x.transitions)) {
```
- **후**:
```ts
// approval-instances(approval_instance)는 상태 변경이 결재 엔진 전용이므로 transitions가 비어 있는 것이 정답
const expected = [...mapEdges()].filter((e) => !e.startsWith('approval_instance:'));
expect([...actual].sort()).toEqual(expected.sort());
for (const d of hrapprovalResources.filter((x) => x.transitions)) {
  if (d.name === 'approval-instances') {
    // approval-instances는 상태 변경이 결재 엔진 전용이므로 transitions가 비어 있음
    expect(d.transitions).toEqual({});
    continue;
  }
```

### `src/server/analytics/dashboard.ts`
- **전**:
```ts
count(*) FILTER (WHERE status <> 'CANCELLED' AND cancelled_at IS NULL)::int AS total
...
[companyId]
```
- **후**:
```ts
count(*) FILTER (WHERE NOT (status = ANY($2::text[])) AND cancelled_at IS NULL)::int AS total
...
[companyId, EXCLUDED_SALES_ORDER_STATUSES]
```

### `tests/pg/pgr7_kpi_dashboard.test.ts`
- **전**:
```ts
expect(typeof body.sales.month_total).toBe('string');
```
- **후**:
```ts
expect(typeof body.sales.month_total).toBe('string');
expect(body.sales.month_count).toBe(1);
expect(body.sales.month_total).toBe('605000');
```

---

## 2. 시험 통과 수 (명령 출력 원문)

```text
 RUN  v4.1.12 A:/lanes/pgr9-int3

 Test Files  13 passed (13)
      Tests  53 passed (53)
   Start at  06:09:37
   Duration  24.86s (transform 544ms, setup 0ms, import 3.81s, tests 18.42s, environment 1ms)
```

```text
 RUN  v4.1.12 A:/lanes/pgr9-int3

 Test Files  2 passed (2)
      Tests  7 passed (7)
   Start at  06:10:04
   Duration  337ms (transform 52ms, setup 0ms, import 95ms, tests 10ms, environment 0ms)
```

```text
[Line Guard] 200줄 초과 파일 개수: 0 (기준선: 0)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```

---

## 3. verify 각 명령 exit code

- `npx tsc --noEmit -p .`: exit code `0`
- `npx vitest run -c vitest.pg.config.mts tests/pg/pgr3_7_ tests/pg/pgr7_kpi_ tests/pg/pgr7_approval_`: exit code `0`
- `npx vitest run src/server/analytics`: exit code `0`
- `node scripts/harness/line-guard.mjs`: exit code `0`
- `npx eslint src/server/analytics tests/pg --ext .ts --max-warnings=0`: exit code `0`
- 체인 전체 (`cmd /c "..."`): exit code `0`
