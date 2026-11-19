# PGR108-PGFIX 작업 보고서

## §1. 실패 확인 (수정 전)
- 명령: `npx vitest run -c vitest.pg.config.mts tests/pg/pgr3_7_registry.test.ts`
- 결과: exit code 1 (8 tests 중 1 failed)
- 실패 내용: `tests/pg/pgr3_7_registry.test.ts:117` (`ⓕ transitions 간선 = 지도 상태 줄, 모든 상태가 check 제약에 있음`)에서 `Received`에 `"evaluation_cycle:ACTIVE>CLOSED"`가 포함되어 `Expected`(28개)와 불일치(29개).

## §2~§5. 수정 파일 및 내용
1. [docs/design/pg-rebuild/01_domain_map.md](file:///A:/lanes/pgr108-pgfix/docs/design/pg-rebuild/01_domain_map.md#L184)
   - 21절 `- 상태:` 줄의 `평가 \`DRAFT → IN_REVIEW → FINALIZED\`;` 뒤에 ` 평가주기 \`ACTIVE → CLOSED\`;` 추가.
2. [tests/pg/fixtures/pgr3_7_map.ts](file:///A:/lanes/pgr108-pgfix/tests/pg/fixtures/pgr3_7_map.ts#L8-L9)
   - `STATE_LABELS`에 `평가주기: 'evaluation_cycle',` 추가.
3. [db/migrations/0069_evaluation_cycle_status_check.sql](file:///A:/lanes/pgr108-pgfix/db/migrations/0069_evaluation_cycle_status_check.sql) (신규)
   - `app.evaluation_cycle`에 `status in ('DRAFT', 'ACTIVE', 'CLOSED')` CHECK 제약(`NOT VALID`) 추가.
4. [tests/pg/w4_h_recruiting.test.ts](file:///A:/lanes/pgr108-pgfix/tests/pg/w4_h_recruiting.test.ts#L72)
   - 평가기간 시드 `status`를 `'OPEN'`에서 `'ACTIVE'`로 변경.
5. [tests/pg/pgr46_audit_query_filters.test.ts](file:///A:/lanes/pgr108-pgfix/tests/pg/pgr46_audit_query_filters.test.ts#L78-L88)
   - 시드 `diff_summary`의 `JE-2026-0042` 및 검색어 `{ q: '0042' }`를 `JE-2026-QX0042` / `{ q: 'QX0042' }`로 변경.
6. [src/components/staff/__tests__/staffManagement.ui.test.tsx](file:///A:/lanes/pgr108-pgfix/src/components/staff/__tests__/staffManagement.ui.test.tsx#L110-L137)
   - 성공 케이스: `await waitFor(() => expect(screen.getByText('2026 H1')).toBeDefined());` 추가.
   - 실패 케이스: `await waitFor(() => expect(toast.error).toHaveBeenCalledWith('오류가 발생했습니다.'));` 추가.

## §6. 검증(verify) 결과
- PG 테스트 8개 파일 (`tests/pg/pgr3_7_registry.test.ts`, `pgr3_4_registry.test.ts`, `pgr46_audit_query_filters.test.ts`, `w4_h_recruiting.test.ts`, `w4_h_people.test.ts`, `w4_h_staff_management.test.ts`, `pgr8_r2_res_hr.test.ts`, `pgr8_r2_recruiting.test.ts`): **8 passed, 39 tests passed** (exit 0)
- UI 테스트 (`npx vitest run -c vitest.ui.config.mts src/components/staff/__tests__/staffManagement.ui.test.tsx`): **1 passed, 7 tests passed** (exit 0)
  - 참고: 기본 설정(`npx vitest run ...`)은 `.test.ts`만 포함하여 `.tsx`를 찾지 못하므로 `-c vitest.ui.config.mts`로 실행함.
- `npx tsc --noEmit -p .`: **exit 0**
- `node scripts/harness/line-guard.mjs`: **PASS** (200줄 초과 0건)
- `node scripts/harness/test-collection-guard.mjs`: **PASS** (미수집 4개, 기준선 4개)
- `node scripts/harness/modal-portal-guard.mjs`: **PASS** (1445 files scanned, 0 unportaled)
- `node scripts/harness/view-inline-guard.mjs`: **PASS** (0 violations)
- `npm run lint`: **PASS** (errors=0, warnings=217, max=220)
