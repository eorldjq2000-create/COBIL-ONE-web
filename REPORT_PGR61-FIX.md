# REPORT_PGR61-FIX: 검수 보정 묶음

## 1. 바뀐 파일과 줄 수
- `src/hooks/v2/pgr59FinanceHooks.test.ts`: 186줄 (+1줄, `// @vitest-environment jsdom`)
- `db/migrations/0055_platform_setting.sql`: 68줄 (+1줄, `platform_setting_updated_by_idx`)
- `src/server/portal/w4/summary.ts`: 61줄 (-7줄, `JOIN app.journal_line`, `JOIN app.journal_entry`, `AND je.status = 'POSTED'`)
- `tests/pg/fixtures/portal_posted_lines.ts`: 26줄 (신규 공용 픽스처)
- `tests/pg/pgr50_portal_bundle.test.ts`: 198줄 (-2줄, 200줄 래칫 준수)
- `tests/pg/w4_u_summary_delivery.test.ts`: 158줄 (+3줄, 픽스처 연동)
- `src/server/finance/w4/monthLock.ts`: 69줄 (+3줄, `cancelled_at = NULL, cancelled_by = NULL, cancel_reason = NULL`)
- `tests/pg/pgr61_month_lock_cancelled.test.ts`: 116줄 (신규 월 마감 취소 행 되살리기 검증 테스트, 120줄 이하)

## 2. §0 구현 전 C1 실패 출력
`tests/pg/pgr61_month_lock_cancelled.test.ts` 작성 후 §4 구현 전 실행 시 `body.locked === false` 실패 확인:
```
 ❯ tests/pg/pgr61_month_lock_cancelled.test.ts (2 tests | 1 failed) 1617ms
     × C1 취소된 잠금 행 되살리기: cancelled_at이 있는 행이 있어도 lock=true로 갱신 시 되살아나야 함 48ms

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  tests/pg/pgr61_month_lock_cancelled.test.ts > PGR61-FIN: 취소된 월 마감 행 되살리기 검증 > C1 취소된 잠금 행 되살리기: cancelled_at이 있는 행이 있어도 lock=true로 갱신 시 되살아나야 함
AssertionError: expected false to be true // Object.is equality

- Expected
+ Received

- true
+ false

 ❯ tests/pg/pgr61_month_lock_cancelled.test.ts:59:29
     57|     expect(postRes.status).toBe(200);
     58|     const postBody = await postRes.json();
     59|     expect(postBody.locked).toBe(true);
```

## 3. verify 단계별 결과 (파일별 통과 수)
1. TypeScript typecheck:
   - `npx tsc --noEmit -p .`: exit code 0
2. PG 테스트:
   - `tests/pg/fk_index.test.ts`: 1 passed
   - `tests/pg/pgr50_portal_bundle.test.ts`: 5 passed
   - `tests/pg/w4_u_summary_delivery.test.ts`: 2 passed
   - `tests/pg/pgr55_portal_summary_posted.test.ts`: 6 passed
   - `tests/pg/pgr58_portal_admin_guard.test.ts`: 8 passed
   - `tests/pg/pgr47_portal_ledger_statement.test.ts`: 4 passed
   - `tests/pg/pgr48_portal_ledger_boundary.test.ts`: 4 passed
   - `tests/pg/pgr59_month_lock.test.ts`: 7 passed
   - `tests/pg/pgr61_month_lock_cancelled.test.ts`: 2 passed
   - `tests/pg/pgr60_platform_setting.test.ts`: 13 passed
   - 소계: 10개 파일 전체 52 passed, exit code 0
3. Hooks 기본 Vitest (Node 환경 with jsdom directive):
   - `src/hooks/v2/pgr59FinanceHooks.test.ts`: 7 passed
   - `src/hooks/__tests__/fu2OpenItemAging.test.ts`: 2 passed
   - 소계: 2개 파일 전체 9 passed, exit code 0
4. Hooks UI Vitest (`vitest.ui.config.mts`):
   - `src/hooks/v2/pgr59FinanceHooks.test.ts`: 7 passed, exit code 0
5. Line Guard:
   - `node scripts/harness/line-guard.mjs`: exit code 0 (200줄 초과 파일 개수: 0)
6. Lint:
   - `npm run lint`: exit code 0 (errors=0 warnings=206 max=220)

## 4. pgr50 최종 줄 수
- `tests/pg/pgr50_portal_bundle.test.ts`: **198줄** (200줄 이하 제한 충족)

## 5. 남은 막음 표
| 파일:줄 | 기다리는 기능 |
|---|---|
| 없음 | 없음 |
