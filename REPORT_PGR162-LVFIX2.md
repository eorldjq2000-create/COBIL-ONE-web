# REPORT_PGR162-LVFIX2

## 1. §1 실패 확인 (55P03)
```text
 FAIL  tests/pg/pg_leave_cancel_lock_order.test.ts > PGR162 승인 휴가 취소는 근태 잠금을 행 잠금보다 먼저 잡는다 > 근태 잠금을 남이 쥔 동안 취소는 신청 행을 잠그지 않고 기다리고, 풀리면 200·역분개 1행
error: could not obtain lock on row in relation "leave_request"
 ❯ ../pgr35-all/node_modules/pg/lib/client.js:694:17
 ❯ tests/pg/pg_leave_cancel_lock_order.test.ts:52:15
```

## 2. 바꾼 줄
- `src/server/hr/leave/requestRules.ts`:
  - 전 (:95-96, :104-106):
    ```ts
    export async function reverseApprovedLeave(client: PoolClient, companyId: string, id: string, reason: string): Promise<void> {
      const req = await readLeaveRequest(client, companyId, id);
    ...
      if (!use.rows[0]) return;
      await lockAttendance(client, companyId);
      await assertOpen(client, req.starts_on, req.ends_on);
    ```
  - 후 (:95-97, :105-106):
    ```ts
    export async function reverseApprovedLeave(client: PoolClient, companyId: string, id: string, reason: string): Promise<void> {
      await lockAttendance(client, companyId);
      const req = await readLeaveRequest(client, companyId, id);
    ...
      if (!use.rows[0]) return;
      await assertOpen(client, req.starts_on, req.ends_on);
    ```
- `tests/pg/pg_leave_cancel_lock_order.test.ts`: 신규 작성

## 3. `wc -l`
```text
  114 src/server/hr/leave/requestRules.ts
   63 tests/pg/pg_leave_cancel_lock_order.test.ts
  177 total
```

## 4. verify 출력 끝 15줄 및 exit code
```text
 Test Files  1 passed (1)
      Tests  2 passed (2)
   Start at  04:01:28
   Duration  411ms (transform 93ms, setup 0ms, import 224ms, tests 3ms, environment 0ms)

[Line Guard] 200줄 초과 파일 개수: 0 (기준선: 0)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
[Error Leak Guard] 에러 원문 노출 매치 건수: 94 (기준선: 94)
[Error Leak Guard] PASS: 에러 원문 노출 래칫 기준선 검사를 통과했습니다.

> my-db@1.0.0 lint
> node scripts/harness/lint-flat.mjs

[lint-flat] errors=0 warnings=217 max=220
```
- exit code: `0`
