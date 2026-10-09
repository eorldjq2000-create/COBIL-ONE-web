# REPORT: C1-3 — 계약 미리보기·확정 API

## 1. 수정 및 생성 파일 목록 (`owns` 대조)
- [x] `src/app/api/sales/contracts/_auth.ts` (신규: 77줄)
- [x] `src/app/api/sales/contracts/preview/route.ts` (신규: 34줄)
- [x] `src/app/api/sales/contracts/route.ts` (신규: 38줄)
- [x] `src/app/api/sales/contracts/route.test.ts` (신규: 147줄)
- [x] `src/app/api/sales/contracts/preview/route.test.ts` (신규: 129줄)
- [x] `src/services/sales/salesContract.ts` (신규: 147줄)
- [x] `src/services/sales/salesContractLoad.ts` (신규: 142줄)
- [x] `src/services/sales/salesContract.test.ts` (신규: 144줄)
- [x] `REPORT_C1-3.md` (신규: 본 보고서)

> 모든 신규 파일 200줄 이하 엄격 준수 (`line-guard.mjs` PASS).

## 2. 채번 카운터 근거 줄 (PLAN line 38)
- `generateDocNumber`는 자체 `DocCounters` 트랜잭션을 통해 원자적으로 순번을 증가 및 기록(`tx.set`)합니다.
- 메인 `db.runTransaction` 내부에서 호출할 경우 Firestore Invariant("모든 읽기는 모든 쓰기 이전에 완료되어야 함") 및 `StrictTransaction`의 `reads before writes` 단언에 위배되므로, 트랜잭션 진입 직전에 사전 채번을 수행했습니다.
- 이는 PLAN.md §4 ("generateDocNumber 가 트랜잭션 밖 함수라면 트랜잭션 전에 번호를 받아 두고 REPORT 에 근거 줄 — 번호 건너뜀은 허용, 중복은 불허") 지침을 엄격히 준수한 것입니다.

## 3. 항목별 구현 및 시험 결과
1. **`_auth.ts`**:
   - `authorizeContract(req, mode: 'V'|'W')`: `authorizePriceList`를 위임 호출하여 V(canViewSales) 및 W(canWriteSales ∧ canApproveOrders, master/admin 면제) 권한을 검증하고, 403 거부 시 `CONTRACT_FORBIDDEN`으로 변환하며 `userData`를 조회하여 반환.
   - `portal-auth-points.mjs` 게이트 검사 통과 (금지된 인증 함수 호출 및 문자열 결합 우회 없음).
2. **`salesContractLoad.ts`**:
   - `validateContractRequest`: Zod strict 스키마(`company_code` 입력 시 400 `INVALID_INPUT`), 날짜 포맷/순서(`INVALID_PERIOD`), 과거 시작일(`START_IN_PAST`), 3650일 초과(`PERIOD_TOO_LONG`) 방어.
   - `loadContractInputs`: 견적 조회(404), 계약 이력(409 `ALREADY_CONTRACTED`), 반려 견적(409 `QUOTATION_REJECTED`), 지점 격리(`readBranchSwitch` + `canSeeDoc` 검증 403 `CONTRACT_FORBIDDEN`), 거래처 조회/상태 검증(400 `CLIENT_REQUIRED`, 404 `CLIENT_NOT_FOUND`), 단가표 문서 일괄 로드.
   - `buildPlan`: `planContractLines` 순수 함수 실행 (`resume_previous: true` 기본값 적용).
3. **`preview/route.ts`**:
   - POST 전용, 권한 W, 화면 표시용 필드 정제(`formatPreviewLines`), DB 쓰기 0회 보장.
4. **`salesContract.ts` (`confirmContract`)**:
   - 단일 트랜잭션: [읽기: 멱등 로그 -> 입력 데이터 -> 회사 프로필] -> [계산: planContractLines, plan_hash 대조(409 `PREVIEW_STALE`), can_confirm 검증(409 `LINES_BLOCKED`), seller 및 client 스냅샷] -> [쓰기: 단가표 문서별 갱신, ClientPriceChanges 이력(줄당 1건), SalesContracts 생성, Quotations 갱신, 멱등 로그 기록].
   - 멱등 재요청 시 200 반환 및 쓰기 0회, 요청 해시 불일치 시 409 `IDEMPOTENCY_KEY_REUSED`.
   - `document_profile` 부재 시 회사명 기본값 적용 및 warnings에 `SELLER_PROFILE_MISSING` 기록.
5. **`route.ts`**:
   - POST 전용, `Idempotency-Key` 헤더 필수 검증(8~128자 영숫자·_- 아니면 400 `IDEMPOTENCY_KEY_REQUIRED`), 성공 시 201 `{contract_id, contract_no, warnings}`, 멱등 재요청 200.
6. **단위 및 라우트 시험 (`salesContract.test.ts`, `route.test.ts`, `preview/route.test.ts`)**:
   - `createStrictTx` 기반 쓰기 개수 단언(단가표 + 이력 + 계약 1 + 견적 1 + 멱등 1) 및 version 중복 0 검증 완료.
   - 변이 1회: 쓰기 후 읽기 발생 시 strictTx가 `reads before writes` 에러를 던짐을 실증.
   - 모든 거부 시험(권한, 지점 격리, 날짜 오류, 해시 불일치, 차단 품목 등)에서 DB 쓰기 0회 단언 통과.

## 4. `verify` 실행 결과 및 종료 코드
명령: `cmd /c "node scripts/harness/kst-guard.mjs && node scripts/harness/error-leak-guard.mjs && npx tsc --noEmit -p . && npx eslint --max-warnings 0 src/app/api/sales/contracts src/services/sales/salesContract.ts src/services/sales/salesContractLoad.ts src/services/sales/salesContract.test.ts && npx vitest run src/app/api/sales src/services/sales src/lib/sales && node scripts/harness/line-guard.mjs && node scripts/harness/portal-auth-points.mjs"`
Exit Code: `0`

### verify 끝 10줄 출력 원문
```text
 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-c1-3

 Test Files  70 passed (70)
      Tests  407 passed (407)
   Start at  17:42:14
   Duration  5.28s (transform 4.13s, setup 0ms, import 46.61s, tests 1.42s, environment 12ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
[Portal Auth Points Gate] PASS (모든 검사 통과)
```

## 5. 미처리 항목 및 발견 사항
- 미처리 항목: 없음 (계획서 요구사항 100% 완료).
- 발견 사항: 없음 (계약 범위 외 파일 수정 0건).
