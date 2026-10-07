# REPORT_MC5: MPS 생산계획 → 자재소요 → 제조오더 초안 파이프라인 완성

## 1~6 항목 대비 구현 현황

| 번호 | 요구사항 | 구현 세부 내용 | 상태 |
|---|---|---|---|
| **①-1** | 확정 보강 (`mps/route.ts`) | 클라이언트가 보낸 `status`, `production_order_id`, `mrp_run_id`, `confirmed_by`, `confirmed_at` 키를 스프레드 전에 제거하여 위조 방지. `status: 'CONFIRMED'`, `confirmed_by: authResult.uid`, `confirmed_at: nowIso` 추가, `merge: true` 배치 저장 유지, 불필요한 plan get 호출 배제. | **완료** |
| **②-2** | 권한 및 입력 검증 (`plan-run/route.ts`) | `checkWritePermission`으로 `canWriteProduction` 권한 검증(미보유 시 403). `planIds` 1~20개 유효성 검증(0개 또는 21개 이상, 빈 문자열 시 400). 타사 company_code 접근 차단. | **완료** |
| **②-3** | Plan 상태 분기 및 중복 방지 (`mpsPlanRun.ts`) | plan 문서 부재 또는 타사 plan은 `NOT_FOUND`, `status !== 'CONFIRMED'`는 `NOT_CONFIRMED`, `production_order_id` 존재 또는 `ProductionOrders/mpsplan-{planId}` 문서 존재 시 `ALREADY_RUN` (쓰기 0건). | **완료** |
| **②-4** | 자재소요 실행 및 제조오더 초안 생성 (`mpsPlanRun.ts`) | `loadMrpInput` 결과 BOM 부재 시 `NO_BOM` (쓰기 0건). BOM 존재 시 `explodeBOM` 실행 후 `saveMrpRun`으로 MrpRuns 1건 저장. `ProductionOrders/mpsplan-{planId}` 고정 ID로 초안 1건 `create`(ALREADY_EXISTS 시 ALREADY_RUN). `materials`의 `required_qty = 자재 qty × 계획 수량` 계산. MpsPlans 문서에 `{ mrp_run_id, production_order_id, status: 'ORDER_DRAFTED' }` 1건 update. 발주(PurchaseOrders) 쓰기 0건. | **완료** |
| **②-5** | 응답 규격 | `{ results: [{ planId, status, productionOrderId, mrpRunId, unresolvedVendorCount }] }` 형식 준수. | **완료** |
| **③-6** | 화면 및 다국어 (`MpsPlanRunButton.tsx`, `MpsContent.tsx`) | 확정 성공 시 전달된 plan_id들로 `POST /api/production/mps/plan-run`을 호출하는 `MpsPlanRunButton` 컴포넌트 생성. 실행 중 비활성화 및 로딩 스피너. 토스트 요약 및 거래처 미지정 안내. `MpsContent.tsx`에 1줄 삽입 및 200줄 래칫 준수. `ko`, `en`, `ja`, `zh` 4개 언어 번역 키 등록. | **완료** |

---

## 신규 테스트 파일 및 테스트 케이스

### 1. `src/app/api/production/mps/route.confirm2.test.ts`
- `확정 시 status CONFIRMED 및 confirmed_by 저장, merge: true 적용` (PASS)
- `클라이언트가 보낸 production_order_id, mrp_run_id, status:ORDER_DRAFTED 는 제거되어 저장` (PASS)

### 2. `src/app/api/production/mps/plan-run/route.test.ts`
- `정상 실행: MrpRuns 1, ProductionOrders create 1(mpsplan-...), plan update 1, required_qty = 자재 qty × 계획수량` (PASS)
- `재실행: ALREADY_RUN 판정 시 쓰기 0건 (plan 또는 order 존재)` (PASS)
- `미확정 plan: NOT_CONFIRMED 판정 및 쓰기 0건` (PASS)
- `BOM 없음: NO_BOM 판정 및 쓰기 0건` (PASS)
- `다른 회사 plan 경로 미접근 및 NOT_FOUND 처리` (PASS)
- `planIds 0개·21개 요청 시 400 거절` (PASS)
- `권한 없음 403 거절 및 쓰기 0건` (PASS)

---

## verify 실행 결과 (최종 로그 발췌)

```text
PASS view-inline guard: 0 violations found
[kst-guard] 실측치: A(toLocale)=86, B(+9h)=2, C(JSX toISO)=1
[kst-guard] 기준선: A=86, B=2, C=1
[kst-guard] PASS: KST 래칫 기준선 검사를 통과했습니다.
[Error Leak Guard] 에러 원문 노출 매치 건수: 92 (기준선: 94)
[Error Leak Guard] PASS: 기준선을 92로 낮출 수 있습니다. (현재: 92 / 기존: 94)
[Modal Portal] PASS: 869 files scanned, 0 unportaled modal elements (allowed baseline: 8 in 7 files)

 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-mc5

 Test Files  34 passed (34)
      Tests  186 passed (186)
   Start at  00:13:53
   Duration  5.75s (transform 2.56s, setup 0ms, import 47.91s, tests 2.74s, environment 5ms)

> my-db@1.0.0 check-i18n
> node scripts/check_i18n.js

[i18n-checker] Currently registered translation keys count: 6800
[i18n-checker] Other missing keys ratchet baseline (maxMissingI18nKeys): 129
[i18n-checker] Hardcoded Korean JSX ratchet baseline (maxHardcodedKoreanJsx): 697
[i18n-checker] Dynamic t(identifier) calls ratchet baseline (maxDynamicI18nCalls): 97
✅ [i18n-checker] 0 dot-notation translation keys missing.
✅ [i18n-checker] Other missing keys count (54) within ratchet limit (129).
✅ [i18n-checker] Dynamic t(identifier) calls count (96) within ratchet limit (97).
✅ [i18n-checker] Hardcoded Korean JSX count (662) within ratchet limit (697).
✅ [i18n-checker] All i18n checks passed cleanly!
[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
Exit code: 0
```
