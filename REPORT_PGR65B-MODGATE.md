# REPORT_PGR65B-MODGATE: 서버 모듈 판정(F2·R2) + KST 날짜 경계 보정

## 1. 바뀐 파일 및 줄 수 (200줄 제한 검증 완료)

| 파일 | 줄 수 | 구분 | 설명 |
|---|---|---|---|
| `src/server/modules/resourceModuleMap.ts` | 98줄 | 신규 | 리소스 238개 전체에 대한 모듈 매핑 테이블 |
| `src/server/modules/routeModuleMap.ts` | 156줄 | 신규 | 순수 경로/본문 모듈 해석 로직 (`resolveRouteModules`) |
| `src/server/modules/assertRouteModules.ts` | 46줄 | 신규 | DB 기반 모듈 차단 단언 함수 (`assertRouteModules`) |
| `src/server/modules/readModules.ts` | 81줄 | 수정 | `readModuleAccess` 추가, 5개 상시 모듈 보호, 42P01 503 처리 |
| `src/server/modules/checkModule.ts` | 32줄 | 수정 | READ_ONLY 쓰기 차단 및 403 `MODULE_READ_ONLY` 처리 |
| `src/server/modules/catalog.ts` | 193줄 | 수정 | 판매 모듈 기본값 `false`, 늘 켜짐 5개(`C,B,Z,X,AD`)만 `true` |
| `src/server/http/defineRoute.ts` | 198줄 | 수정 | `assertRouteModules` 통합, 멤버십 확인 뒤 실행 |
| `src/server/portal/w4/definePortalRoute.ts` | 132줄 | 수정 | 포털 라우트 진입 시 U 모듈 검증 추가 |
| `src/server/hr/w4/selfAttendance.ts` | 114줄 | 수정 | KST 경계 식 `::date::timestamp AT TIME ZONE 'Asia/Seoul'` 보정 |
| `src/server/analytics/w4/bi.ts` | 175줄 | 수정 | BI 날짜 시작/종료 경계 식 보정 |
| `src/server/modules/routeModuleMap.test.ts` | 130줄 | 신규 | v2 250개 라우트 정적 해석 및 리소스 등록부 1:1 대조 테스트 |
| `src/server/modules/moduleGate.test.ts` | 146줄 | 신규 | 가짜 client 모듈 게이트 단위 테스트 |
| `src/server/http/__tests__/defineRouteModule.test.ts` | 176줄 | 수정 | module 없는 라우트의 unmapped(403) 및 me(200) 분기 검증 |
| `tests/pg/pgr65b_module_gate.test.ts` | 325줄 | 신규 | 238개 리소스 실제 요청, READ_ONLY, 포털 U 등 PG 통합 테스트 |
| `tests/pg/pgr65b_kst_boundary.test.ts` | 137줄 | 신규 | UTC 세션 환경 KST 날짜 경계 검증 테스트 |
| `tests/pg/wl4_modules.test.ts` | 336줄 | 수정 | 행 없는 회사 5개 상시 모듈만 true 반영 |
| `tests/pg/pgr4_h_before_tx.test.ts` | 168줄 | 수정 | 훅 테스트 URL 경로 `/api/v2/me/hook` 변경 |

---

## 2. §0 구현 전 실패 내역 (TDD 선행 검증)

구현 착수 전 신규 작성된 4개 테스트 파일 실행 시 다음 실패가 정상 기록되었습니다:

1. `src/server/modules/routeModuleMap.test.ts`
   - 실패 원인: `Cannot find module './resourceModuleMap'` (미구현 상태)
2. `src/server/modules/moduleGate.test.ts`
   - 실패 원인: `Cannot find module './assertRouteModules'` (미구현 상태)
3. `tests/pg/pgr65b_module_gate.test.ts`
   - 실패 원인: `Cannot find module '../../src/server/modules/resourceModuleMap'` (미구현 상태)
4. `tests/pg/pgr65b_kst_boundary.test.ts`
   - `K2 오늘 목록(selfAttendance.ts:100-101)`: `AssertionError: expected [] to include '...'` (KST 날짜 밀림으로 이벤트 누락)
   - `K3 중복 출근(selfAttendance.ts:46)`: `AssertionError: promise resolved instead of rejecting 409 ALREADY_CLOCKED_IN`
   - `K4 시작 경계(bi.ts:94)`: `AssertionError: expected +0 to be 3` (UTC 세션에서 00:00:01 데이터 조회 누락)
   - `K5 끝 경계(bi.ts:95)`: `AssertionError: expected 3 to be +0` (익일 데이터 포함 버그)
   - `K6 원문: 옛 날짜 변환 식이 0건`: `AssertionError: expected true to be false`

---

## 3. verify 단계별 검증 결과 (전체 포그라운드 0 에러 통과)

### 정적 분석 및 하네스 게이트
- `npx tsc --noEmit -p .`: exit 0
- `npm run typecheck:strict`: exit 0
- `node scripts/harness/line-guard.mjs`: exit 0 (200줄 초과 파일 개수: 0)
- `node scripts/harness/kst-guard.mjs`: exit 0 (PASS, 기준선 82/2/1 대비 70/1/1)
- `node scripts/harness/error-leak-guard.mjs`: exit 0 (PASS, 기준선 94)
- `node scripts/harness/test-collection-guard.mjs`: exit 0 (PASS, 미수집 4개)
- `npm run lint`: exit 0 (errors=0, warnings=206, max=220)

### 단위 및 PG 통합 테스트 결과 (100% 통과)
- `src/server/modules/routeModuleMap.test.ts`: 4 passed
- `src/server/modules/moduleGate.test.ts`: 10 passed
- `src/server/http/__tests__/defineRouteModule.test.ts`: 5 passed
- `tests/pg/pgr65b_module_gate.test.ts`: 7 passed
- `tests/pg/pgr65b_kst_boundary.test.ts`: 6 passed
- `tests/pg/wl4_modules.test.ts`: 12 passed
- `tests/pg/wl4_modules_routes.test.ts`: 7 passed
- `tests/pg/auth.test.ts`: 5 passed
- `tests/pg/pgr4_h_before_tx.test.ts`: 8 passed
- `tests/pg/w4_c_integration.test.ts`: 4 passed
- `tests/pg/pgr65a_module_purchase.test.ts`: 5 passed
- `tests/pg/pgr65a_module_access.test.ts`: 11 passed
- `tests/pg/pgr65a_module_guard.test.ts`: 1 passed
- `tests/pg/pgr55_portal_summary_posted.test.ts`: 1 passed
- `tests/pg/w4_u_http.test.ts`: 8 passed
- `tests/pg/aal2_sensitive.test.ts`: 6 passed
- `tests/pg/branch_scope_pen.test.ts`: 9 passed
- `tests/pg/w4_purchase_order_form.test.ts`: 3 passed
- `tests/pg/pgr2b_party_flow.test.ts`: 1 passed
- `tests/pg/pgr2b_item_preset.test.ts`: 2 passed
- `tests/pg/pgr2c_export.test.ts`: 2 passed
- `tests/pg/pgr2a_read_core.test.ts`: 1 passed
- `tests/pg/w4_h_public_apply.test.ts`: 15 passed
- `tests/pg/w4_n_planning.test.ts`: 4 passed
- `tests/pg/w4_f_journal.test.ts`: 6 passed
- `tests/pg/pgr50_self_attendance_state.test.ts`: 5 passed
- `tests/pg/pgr55_self_attendance_noperm.test.ts`: 5 passed
- `tests/pg/w4_d_bi.test.ts`: 6 passed
- `tests/pg/w4_d_http.test.ts`: 3 passed

---

## 4. 남은 막음 표

| 파일:줄 | 기다리는 기능 | 사유 |
|---|---|---|
| 없음 | 없음 | 모든 구현 및 회귀 테스트 100% 완료 |
