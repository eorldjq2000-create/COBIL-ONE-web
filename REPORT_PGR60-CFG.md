# REPORT: PGR60-CFG 운영자 전역 설정(토큰 단가) + 직원관리 지점 목록 v2

## 1. 바꾼 파일 목록 (owns 대조)
- `db/migrations/0055_platform_setting.sql` (신규) - `app.platform_setting` 테이블, `app.platform_setting_get`, `app.operator_set_platform_setting` 마이그레이션
- `src/server/ai/w4/tokens.ts` (수정) - `getAiTokenCost` 함수 추가, `lockAndAssertTokens` 반환형 `Promise<number>`, `debitAiTokens` cost 인자 추가, 상대 경로 import
- `src/server/ai/w4/execute.ts` (수정) - `lockAndAssertTokens`에서 반환된 `tokenCost`를 `debitAiTokens`로 전달
- `src/server/ai/w4/outbound.test.ts` (수정) - `mockClient.query`에 `platform_setting_get` 분기 추가
- `tests/pg/pgr60_platform_setting.test.ts` (신규, 197줄) - P1~P6, A1~A3, R1~R4 총 13개 테스트
- `apps/admin/src/server/platformSettings.ts` (신규) - `getPlatformSettings`, `setPlatformSetting` 운영자 서버 로직
- `apps/admin/src/app/api/v2/operator/platform-settings/route.ts` (신규) - GET/PUT 라우트 핸들러 및 zod 검증
- `apps/admin/src/components/settings/TokenCostSection.tsx` (신규, 94줄) - 운영자 AI 토큰 단가 설정 UI 컴포넌트
- `apps/admin/src/components/settings/AdminPricingSection.tsx` (수정) - `TokenCostSection` 삽입
- `apps/admin/src/components/settings/__tests__/tokenCostSection.ui.test.tsx` (신규, 91줄) - T1~T3 UI 단위 테스트
- `src/hooks/useStaffManagement.ts` (수정, 198줄) - `/api/v2/me`를 통한 지점 목록 로드 및 구 경로 폴백 제거
- `src/components/staff/__tests__/staffManagement.ui.test.tsx` (수정, 199줄) - `/api/v2/me` 목킹 및 구 경로 미호출 검증 테스트 추가
- `REPORT_PGR60-CFG.md` (신규) - 완료 보고서

## 2. §0 시험이 §1 전에 실패했던 출력 요약
`tests/pg/pgr60_platform_setting.test.ts` 작성 후 §1 구현 전 초기 실행 결과:
```
 RUN  v4.1.12 A:/lanes/pgr60-cfg

 ❯ tests/pg/pgr60_platform_setting.test.ts (13 tests | 13 failed) 1613ms
     × P1 운영자 저장 6ms
       -> error: function app.operator_set_platform_setting(unknown, unknown, jsonb) does not exist
     × P2 비활성 운영자 거부 1ms
     × P3 잘못된 값 거부 1ms
     × P4 모르는 키 거부 3ms
     × P5 앱 역할 쓰기 불가 2ms
       -> AssertionError: expected '42883' to be '42501'
     × P6 앱 역할 읽기 가능 1ms
     × A1 기본값 10 1ms
     × A2 설정값 적용 1ms
       -> error: function app.operator_set_platform_setting(unknown, unknown, jsonb) does not exist
     × A3 설정값 기준 부족 1ms
     × R1 운영자 라우트 저장 7ms
       -> Error: Cannot find module '/apps/admin/src/app/api/v2/operator/platform-settings/route'
     × R2 운영자 라우트 조회 3ms
     × R3 라우트 본문 검증 1ms
     × R4 운영자 아님 1ms

 Test Files  1 failed (1)
      Tests  13 failed (13)
```

## 3. verify 결과 끝 10줄
`cmd /c "npx tsc --noEmit -p . && npx tsc --noEmit -p apps/admin && npx vitest run -c vitest.pg.config.mts tests/pg/pgr60_platform_setting.test.ts tests/pg/pgr56_ai_token_debit.test.ts tests/pg/w4_d_ai_boundary.test.ts tests/pg/w4_ad_operator_audit.test.ts tests/pg/w4_bs2_refund.test.ts && npx vitest run src/server/ai/w4/outbound.test.ts src/components/staff/__tests__/staffManagement.ui.test.tsx apps/admin/src/components/settings/__tests__/tokenCostSection.ui.test.tsx && node scripts/harness/line-guard.mjs && node scripts/harness/modal-portal-guard.mjs && node scripts/harness/view-inline-guard.mjs && npm run lint"` 실행 결과:

```
 Test Files  1 passed (1)
      Tests  3 passed (3)
   Start at  00:07:48
   Duration  282ms (transform 67ms, setup 0ms, import 91ms, tests 23ms, environment 0ms)

[Line Guard] 200줄 초과 파일 개수: 0 (기준선: 0)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
[Modal Portal] PASS: 1432 files scanned, 0 unportaled modal elements (allowed baseline: 8 in 7 files)
PASS view-inline guard: 0 violations found

> my-db@1.0.0 lint
> node scripts/harness/lint-flat.mjs

[lint-flat] errors=0 warnings=220 max=220
```

추가 전용 UI 테스트 검증:
- `npx vitest run -c vitest.ui.config.mts src/components/staff/__tests__/staffManagement.ui.test.tsx`: 6 passed (exit 0)
- `npx vitest run -c apps/admin/vitest.config.mts apps/admin/src/components/settings/__tests__/tokenCostSection.ui.test.tsx`: 3 passed (exit 0)

## 4. 남은 막음
| 파일:줄 | 기다리는 기능 |
|---|---|
| 없음 | 없음 |
