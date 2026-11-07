# PGR10-KFIX1 구현 보고

2026-11-08 KST, `rebuild/pgr10-kfix1`. PLAN.md의 7개 항목을 순서대로 반영했다.
시작 시 추적 파일 변경은 없었으며, 기존 `.handoff-snapshot.json`, `_prod_batches/AGY-pgr10-kfix1-1/`, `agy_run.log`는 보존했다.
하위 에이전트, 커밋, push, 배포, 전체 하네스는 실행하지 않았다. 시험은 모두 포그라운드에서 실행했다.

## 항목별 구현 및 시험

| 항목 | 바꾼 파일:줄 | 동작 및 시험 이름 |
| --- | --- | --- |
| 1 K1 신청인 | `src/components/trade/LcForm.tsx:35`, `src/components/trade/useLcRegistry.ts:63`, `src/app/[lang]/orders/trade-docs/__tests__/lc.ui.test.tsx:84` | parties의 legal_name을 표시하고 id를 선택값으로 사용한다. 미선택·조회 중·조회 실패에는 제출을 막고 UUID도 검증한다. 시험: `selects applicant by legal_name and submits its party_id with Idempotency-Key`. 필수값을 채워도 신청인 미선택이면 제출 0회, 목록 선택 후 party_id와 멱등 키를 단언한다. |
| 2 K4 검사 기준서 | `src/app/[lang]/production/qc/components/QcContent.tsx:45`, `src/app/[lang]/production/qc/__tests__/qc.ui.test.tsx:94`, `src/app/[lang]/production/qc/__tests__/qcCriteria.ui.test.tsx:21` | 선택 주문의 item_id로 quality-specs를 조회하고 revision을 표시한다. 선택한 기준서의 id만 quality_spec_id로 보낸다. 미선택 제출 0회, 기준서 없음·조회 실패·다른 품목 기준서는 준비 중이다. 시험: `QcContent: QC 판정 등록 시 POST /api/v2/r/quality-inspections 와 Idempotency-Key 가 1회 전송된다`, `검사 기준서 %s이면 준비 중으로 제출을 막는다` 3개 사례. |
| 3 K4 NCR→CAPA | `src/components/qms/tabs/QmsNcrsTab.tsx:33`, `src/app/[lang]/production/qc/__tests__/qmsThirdTabs.ui.test.tsx:46` | 전이는 실제 계약인 `{ from, to }`를 사용한다. 실패하면 생성한 CAPA의 `/cancel`을 호출한다. 시험: `QmsNcrsTab: transition 실패 시 생성 CAPA를 취소하여 남는 활성 데이터 0건 (B)`. 취소 본문과 1회 호출, 남는 활성 CAPA 0건, 성공 토스트 0회를 단언한다. |
| 4 K4 금액 오류 | `src/components/costing/MonthlyActualTab.tsx:28`, `src/app/[lang]/production/costing/__tests__/costingError.ui.test.tsx:55` | 정수 문자열만 BigInt로 변환한다. 잘못된 값은 합계·실제·표준·차이 모두 `-`로 표시하고 오류 alert를 낸다. 시험: `금액 %s는 0원 대신 - 및 오류를 표시한다` 6개 사례(invalid, 소수, 빈 문자열, 공백, null, undefined). 큰 금액과 음수도 함께 검증하며 기존 정밀도 시험을 유지했다. |
| 5 K3 MRP 응답 | `src/app/[lang]/production/mrp/components/MrpCreateProductionOrderButton.tsx:139`, `src/app/[lang]/production/qc/__tests__/mrpResponse.ui.test.tsx:31` | 오류 응답의 JSON 해석에 실패하면 전용 오류 토스트를 표시한다. 시험: `JSON 파싱 실패 응답은 오류 토스트를 표시하고 성공 처리하지 않는다`. HTML 502 응답, 실제 클릭·요청 본문·성공 토스트 0회·버튼 재활성화를 단언한다. 시험 경로는 PLAN이 허용한 qc 테스트 디렉터리다. |
| 6a K7 응답 ID | `src/hooks/offline-sync/flushHelpers.ts:134`, `src/hooks/offline-sync/processFlush.ts:110`, `src/app/[lang]/settings/__tests__/offlineRecovery.ui.test.tsx:33` | 응답 id가 없거나 유효한 문자열이 아니면 MISSING_RESPONSE_ID로 즉시 DLQ 이송한다. tx_ 대체값과 recordId 폴백을 없앴다. 시험: `응답 ID가 유효하지 않으면 즉시 DLQ 및 임시 ID 치환 0회: %j` 5개 사례. 부모와 의존 항목의 DLQ, 치환 이벤트 0회, 재시도 없음, 성공 토스트 0회를 검증한다. |
| 6b K7 충돌 | `src/hooks/offline-sync/processFlush.ts:30`, `src/app/[lang]/settings/__tests__/offlineRecovery.ui.test.tsx:55` | conflict 항목을 classifyQueuedAction의 기존 수동 검토 분기로 전달한다. owns 밖 분류 함수는 고치지 않았다. 영속 큐에 별도 수동 검토 플래그를 강제하지 않아 사용자가 충돌을 해소하면 재개된다. 시험: `409 항목은 다음 flush의 PATCH·토스트를 생략하고 사용자가 해결한 뒤 재개한다`. 두 번째 flush의 fetch·오류 토스트 증가 0회, 해소 후 새 row_version과 같은 멱등 키를 검증한다. |
| 7 KPI | `src/server/analytics/dashboard.ts:7`, `tests/pg/pgr7_kpi_dashboard.test.ts:60` | 생산 주문 전용 제외 목록 CANCELLED를 사용한다. 판매 수주용 목록은 판매 집계에만 사용한다. 시험: `취소 상태 생산 주문은 cancelled_at이 없어도 생산 합계에서 제외한다` 및 기존 KPI 시험 전체. |

## 실제 자원 계약 확인

| 자원 | 확인한 정의:줄 | 사용 필드 |
| --- | --- | --- |
| parties | `src/server/resources/domains/master.ts:39` | 공통 id, legal_name |
| letter-of-credits | `src/server/resources/domains/sales_purchase_trade.ts:52` | lc_no, party_id(UUID), currency_code, amount, expires_on |
| production-orders | `src/server/resources/domains/production_planning_order.ts:14` | item_id, bom_id, document_no, status. 생산 취소 상태는 CANCELLED다. |
| quality-specs | `src/server/resources/domains/quality_finance_quality.ts:35` | 공통 id, item_id, revision |
| quality-inspections | `src/server/resources/domains/quality_finance_quality.ts:60` | quality_spec_id, source_type, source_id |
| nonconformances / capas | `src/server/resources/domains/quality_finance_quality.ts:95`, `:110` | description, status / nonconformance_id, root_cause, action_plan. CAPA는 cancellable:true다. |
| 전이 / 취소 | `src/app/api/v2/r/[resource]/[id]/transition/route.ts:21`, `src/app/api/v2/r/[resource]/[id]/cancel/route.ts:14` | from·to / reason |
| 원가 엔진 | `src/server/engines/costing/read.ts:4`, `:20` | 합계 3종과 amount_krw, standard_amount_krw, variance_amount_krw의 문자열 |

## 자원 보강 필요 및 범위 제약

| 자원·필드 | 기존 사용처 | 처리 |
| --- | --- | --- |
| quality-inspections의 판정·샘플 수·불량 수·메모 입력 필드 | `src/app/[lang]/production/qc/components/QcJudgmentModal.tsx:13` | 현재 createSchema에 없으므로 QcContent에서는 해당 모달을 사용하지 않고 기준서 선택·검사 등록 폼을 렌더링한다. 입력을 받고 버리는 동작을 없앴다. 원래 모달 파일은 owns 밖이라 수정하지 않았다. |
| CAPA 보상 취소까지 실패하는 경우 | `src/components/qms/tabs/QmsNcrsTab.tsx:45` | 성공으로 처리하지 않고 생성 문서와 취소 실패를 명시한다. 이 경로의 서버 간 원자성은 프런트엔드 보상 호출만으로 보장할 수 없다. 활성 데이터 0건 시험은 전이 실패 후 취소 성공 경로를 검증한다. |
| 기존 LC의 신청인 외 추가 입력 | `src/components/trade/LcForm.tsx:16`, `src/components/trade/useLcRegistry.ts:90` | 기존 issuing_bank·beneficiary·항구·선적 기한·부가조건·메모 등의 v2 매핑은 이번 계약의 신청인 변경 외 범위여서 재작성하지 않았다. |

공용 컴포넌트의 외부 props·내보내는 이름·훅 반환 모양은 유지했다.
공통 _K_RULES.md의 서버 수정 금지보다 구체적인 PLAN의 owns 및 항목 7에 따라 dashboard.ts의 생산 제외 목록만 수정했다.

## 호출부 전수 조회

`rg -n 'LcForm|useLcRegistry|QcContent|QmsNcrsTab|MonthlyActualTab|MrpCreateProductionOrderButton|flushHelpers|processFlush|getDashboardAnalytics' src tests apps scripts --glob '*.{ts,tsx,js,mjs}'`로 확인했다. apps·scripts에는 해당 컴포넌트·훅의 추가 호출부가 없었다.

| 대상 | 호출부 |
| --- | --- |
| LcForm / useLcRegistry | `src/app/[lang]/orders/trade-docs/lc/page.tsx:30`, `:73`; `src/components/trade/lcRender.test.ts:59`, `:63`; `src/app/[lang]/orders/trade-docs/__tests__/lc.ui.test.tsx:8`의 페이지 경유 |
| QcContent | `src/components/qms/tabs/QmsFinishedGoodsTab.tsx:7`; `src/app/[lang]/production/qc/__tests__/qc.ui.test.tsx:82`, `:135`; 신규 `qcCriteria.ui.test.tsx:37` |
| QmsNcrsTab | `src/components/qms/QmsDashboardView.tsx:106`; `src/app/[lang]/production/qc/__tests__/qmsTabs.ui.test.tsx:51`, `qmsThirdTabs.ui.test.tsx:77` |
| MonthlyActualTab | `src/app/[lang]/production/costing/page.tsx:19`; `src/app/[lang]/production/costing/__tests__/costing.ui.test.tsx:70`, `:170`; `costingError.ui.test.tsx:45`, `:67` |
| MrpCreateProductionOrderButton | `src/app/[lang]/production/mrp/components/MrpContent.tsx:166`; 신규 `src/app/[lang]/production/qc/__tests__/mrpResponse.ui.test.tsx:33` |
| flushHelpers | `src/hooks/offline-sync/processFlush.ts:10`; `src/hooks/offline-sync/flushHelpers.path.test.ts:2`; `src/app/[lang]/settings/__tests__/syncCenter.ui.test.tsx:5`, `offlineQueue.ui.test.tsx:2` |
| processFlush | `src/hooks/useOfflineSyncQueue.ts:158`, `:161`; 위 settings 시험 및 신규 `offlineRecovery.ui.test.tsx:42`, `:61`, `:64`, `:73` |
| getDashboardAnalytics | `src/app/api/v2/analytics/dashboard/route.ts:9`; `tests/pg/pgr7_kpi_dashboard.test.ts:2`의 API 경유 |

## verify 실행 명령 및 원문 결과

Windows PowerShell에서는 `npx.cmd`를 사용했다. node_modules는 다른 레인의 junction이므로 Vite 설정 임시파일 및 캐시 쓰기를 피하려고 `--configLoader native --cache=false`를 사용했다. 타입 검사의 `--incremental false`는 빌드 캐시 쓰기만 끈다. ESLint flat config에 맞춰 지원하지 않는 --ext를 빼고 [lang] 경로는 동일 범위의 glob으로 지정했다.

1. `npx.cmd tsc --noEmit -p . --incremental false` — exit 0, stdout 없음, 타입 오류 0건.
2. `npx.cmd vitest run -c vitest.ui.config.mts --configLoader native --cache=false` — exit 0.

```text
 Test Files  30 passed (30)
      Tests  113 passed (113)
   Start at  08:37:57
   Duration  43.05s (transform 1.23s, setup 0ms, import 9.67s, tests 3.65s, environment 24.19s)
```

3. `npx.cmd vitest run -c vitest.pg.config.mts --configLoader native --cache=false tests/pg/pgr7_kpi_` — exit 0.

```text
 Test Files  3 passed (3)
      Tests  18 passed (18)
   Start at  08:37:25
   Duration  4.94s (transform 152ms, setup 0ms, import 543ms, tests 3.92s, environment 0ms)
```

4. `node scripts/harness/line-guard.mjs` — exit 0.

```text
[Line Guard] 200줄 초과 파일 개수: 0 (기준선: 0)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```

5. `npx.cmd eslint src/components/trade src/components/qms src/components/costing "src/app/*/production/**/*.{ts,tsx}" src/hooks/offline-sync src/server/analytics --max-warnings=0` — exit 0, stdout 없음.
6. PLAN 지정 6개 파일에서 `rg -n 'catch\(\(\) *=> *(null|0)|tx_\$' -- $files` 실행. rg의 미일치 exit 1을 `! grep`과 같은 통과 exit 0으로 검사했다.

```text
PASS: prohibited fallback patterns = 0
```

추가로 기존 호출부 시험을 실행했다.

`npx.cmd vitest run --configLoader native --cache=false src/components/trade/lcRender.test.ts src/hooks/offline-sync/flushClassify.logic.test.ts src/hooks/offline-sync/flushHelpers.path.test.ts src/components/costing/costingComponents.test.ts` — exit 0.

```text
 Test Files  4 passed (4)
      Tests  31 passed (31)
   Start at  08:39:38
   Duration  1.01s (transform 475ms, setup 0ms, import 1.07s, tests 37ms, environment 0ms)
```

단계별 시험도 모두 exit 0이었다: LC 1파일·2개, QC 초기 4파일·13개, 원가 2파일·10개, 최종 QC+설정 10파일·34개. 전체 UI 결과와 중복 집계하지 않는다.

### 실행 환경 때문에 실패한 최초 명령

| 명령 | exit | 핵심 원문 및 처리 |
| --- | --- | --- |
| `npx vitest run -c vitest.ui.config.mts src/app/[lang]/orders/trade-docs/__tests__/lc.ui.test.tsx` | 1 | `PSSecurityException`, `npx.ps1` 실행 정책. npx.cmd로 변경했다. |
| 위 명령의 npx.cmd 버전 | 1 | `EPERM: operation not permitted, open ...node_modules\.vite-temp\vitest.ui.config.mts.timestamp-...mjs`. native 설정 로더와 캐시 비활성화 후 LC 시험 exit 0. |
| PLAN ESLint 명령의 npx.cmd 버전(--ext 포함) | 1 | `Invalid option '--ext'`. flat config에서 지원하지 않아 옵션을 제거했다. |
| --ext 제거 후 동일 ESLint 경로 | 1 | `No files matching the pattern "src/app/[lang]/production" were found.` 경로 glob을 위 최종 명령으로 수정한 뒤 exit 0. |

## 수정 파일 목록

위 표의 구현 파일 9개, 기존 시험 5개, 신규 시험 3개, 이 보고서 1개로 총 18개이며 모두 owns 안이다.
신규 시험은 `qc/__tests__/mrpResponse.ui.test.tsx`, `qc/__tests__/qcCriteria.ui.test.tsx`, `settings/__tests__/offlineRecovery.ui.test.tsx`이다.
기준선·게이트·API·자원 스키마는 변경하지 않았다. 전체 하네스 및 배포 검증은 사용자 지시로 미실행이다.

최종 `git diff --check`는 exit 0이었다. 변경 파일 각각을 PLAN owns 목록과 대조하고, 엄격한 UTF-8 디코딩·BOM 바이트·줄 수를 검사한 PowerShell 검사의 원문 결과:

```text
PASS: 18 changed files, owns OK, UTF-8 without BOM, <=200 lines
```

구현 파일 9개의 기존 Firestore·옛 API 패턴을 `rg -ln`으로 조회한 결과(exit 0):

```text
src/hooks/offline-sync/flushHelpers.ts
src/app/[lang]/production/mrp/components/MrpCreateProductionOrderButton.tsx
```

flushHelpers의 기존 파일 업로드와 MRP의 기존 BOM 조회·생산지시 API 경로다. 이번 계약에 없는 전면 이관은 하지 않았다.
