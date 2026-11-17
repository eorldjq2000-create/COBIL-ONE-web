# REPORT_PGR91-HARNESSFIX: 하네스를 막는 시험 2건과 자금 예측 KST 수정

## 1. 개요
- 계약: `PGR91-HARNESSFIX`
- 목적: 전체 하네스에서 결제 작업과 무관하게 깨진 시험 2건(날짜 고정 자금 예측 시험, 모의 함수 상태 오염 토큰 견적 화면 시험)을 원인대로 수정하고, 자금 예측 기준일 기본값을 UTC에서 KST로 전환
- 수정 대상 파일(`owns`):
  - `src/server/finance/w4/treasury.ts`
  - `tests/pg/w4_f_tax_assets.test.ts`
  - `src/app/[lang]/settings/billing/components/__tests__/tokenQuoteSummary.ui.test.tsx`
  - `REPORT_PGR91-HARNESSFIX.md`

---

## 2. §0 실패 확인 (수정 전)

### 1) `tests/pg/w4_f_tax_assets.test.ts`
- 명령어: `npx vitest run -c vitest.pg.config.mts tests/pg/w4_f_tax_assets.test.ts`
- 실패 시험: `W4 Tax Invoices, Assets, Treasury, Statements, and Tools HTTP + PostgreSQL > creates cash flow plans and provides treasury forecasts`
- 실패 원인:
  ```
  AssertionError: expected 1 to be greater than or equal to 2
   ❯ tests/pg/w4_f_tax_assets.test.ts:143:56
      141|     const forecastRes = await treasuryGet(request(env, 'GET', 'finance/treasury?kind=FORECAST'));
      142|     expect(forecastRes.status).toBe(200);
      143|     expect((await forecastRes.json()).timeline.length).toBeGreaterThanOrEqual(2);
  ```
  시험 항목 날짜가 `2026-11-15`, `2026-11-20`으로 고정되어 있으나 기준일 기본값이 현재 날짜(2026-11-18)여서 `flow_date >= asOf` 조건에 11-15 항목이 제외되어 1건만 반환됨.

### 2) `src/app/[lang]/settings/billing/components/__tests__/tokenQuoteSummary.ui.test.tsx`
- 명령어: `npx vitest run -c vitest.ui.config.mts src/app/[lang]/settings/billing/components/__tests__/tokenQuoteSummary.ui.test.tsx`
- 실패 시험: `TokenQuoteSummary UI > 모바일 터치 크기: 바꾸기 버튼 min-h-11, 충전 버튼 w-full`
- 실패 원인:
  ```
  TestingLibraryElementError: Unable to find role="button" and name "5,000개로 바꾸기"
   ❯ src/app/[lang]/settings/billing/components/__tests__/tokenQuoteSummary.ui.test.tsx:112:37
      112|     const suggestBtn = await screen.findByRole('button', { name: '5,000개로 바꾸기' });
  ```
  이전 테스트(U5)에서 `mockResolvedValueOnce`로 주입된 목 응답 대기열이 `vi.clearAllMocks()`로 제거되지 않고 남아, 다음 테스트가 해당 값(`cheaperQuantity: null`)을 받아 제안 버튼이 렌더링되지 않음.

---

## 3. 수정 내역

### 1) `src/server/finance/w4/treasury.ts`
- `import { toKstDateString } from '@/lib/kst';` 추가
- 라인 52(수정 후 53): `const asOf = input.as_of_date ?? toKstDateString();` 로 변경하여 기준일 기본값을 UTC에서 KST로 일치시킴.

### 2) `tests/pg/w4_f_tax_assets.test.ts`
- 라인 141: `finance/treasury?kind=FORECAST&as_of_date=2026-11-01` 로 기준일을 명시적으로 고정.
- 라인 143: `const forecastJson = await forecastRes.json();` 로 추출 후 기존 `toBeGreaterThanOrEqual(2)` 단언 유지 및 `expect(forecastJson.as_of_date).toBe('2026-11-01');` 단언 추가.

### 3) `src/app/[lang]/settings/billing/components/__tests__/tokenQuoteSummary.ui.test.tsx`
- 라인 23: `beforeEach(() => { vi.clearAllMocks(); mockV2Fetch.mockReset(); });` 로 변경하여 매 테스트 시작 전 목 호출 이력과 mockResolvedValueOnce 대기열을 완전히 초기화.

---

## 4. 고친 뒤 시험 결과 (시험 이름별)

### 1) `tests/pg/w4_f_tax_assets.test.ts`
- 결과: **5 passed (5)**
  - PASS: `creates tax invoices and verifies balance sheet / journal impact`
  - PASS: `handles asset depreciation and asset disposal`
  - PASS: `creates cash flow plans and provides treasury forecasts`
  - PASS: `generates trial balance, balance sheet, income statement, and KPI`
  - PASS: `verifies tax tools and closing checklists`

### 2) `src/app/[lang]/settings/billing/components/__tests__/tokenQuoteSummary.ui.test.tsx`
- 결과: **6 passed (6)**
  - PASS: `U1: 견적 금액, 부가세, 잔액 표시 및 충전 버튼 활성화`
  - PASS: `U2: 할인율 적용 시 공급가액 및 할인 배지 표시`
  - PASS: `U3: 더 유리한 구간 제안(cheaperQuantity) 및 클릭 시 수량 변경 호출`
  - PASS: `U4: 견적 API 오류 시 에러 메시지 표시`
  - PASS: `U5: 결제 진행 중 상태(isCharging=true)에서 충전 버튼 비활성화 및 스피너`
  - PASS: `모바일 터치 크기: 바꾸기 버튼 min-h-11, 충전 버튼 w-full`

---

## 5. Verify 실행 결과 (Exit Code 0)

실행 명령:
```bash
cmd.exe /c "npx tsc --noEmit -p . && npx vitest run -c vitest.pg.config.mts tests/pg/w4_f_tax_assets.test.ts && npx vitest run -c vitest.ui.config.mts src/app/[lang]/settings/billing/components/__tests__/tokenQuoteSummary.ui.test.tsx && node scripts/harness/kst-guard.mjs && node scripts/harness/line-guard.mjs && node scripts/harness/modal-portal-guard.mjs && node scripts/harness/view-inline-guard.mjs && npm run lint"
```

Verify 꼬리 출력 20줄:
```text
 Test Files  1 passed (1)
      Tests  5 passed (5)
   Start at  06:39:01
   Duration  4.02s (transform 629ms, setup 0ms, import 1.12s, tests 2.66s, environment 0ms)


 RUN  v4.1.12 A:/lanes/pgr91-harnessfix

(node:84020) ExperimentalWarning: localStorage is not available because --localstorage-file was not provided.
(Use `node --trace-warnings ...` to show where the warning was created)

 Test Files  1 passed (1)
      Tests  6 passed (6)
   Start at  06:39:08
   Duration  3.55s (transform 83ms, setup 0ms, import 472ms, tests 1.70s, environment 1.16s)

[kst-guard] 실측치: A(toLocale)=70, B(+9h)=1, C(JSX toISO)=1
[kst-guard] 기준선: A=82, B=2, C=1
[kst-guard] PASS (개선 감지): 기준선을 다음으로 낮출 수 있습니다 -> A: 70 (기준선 82), B: 1 (기준선 2)
[Line Guard] 200줄 초과 파일 개수: 0 (기준선: 0)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
[Modal Portal] PASS: 1443 files scanned, 0 unportaled modal elements (allowed baseline: 8 in 7 files)
PASS view-inline guard: 0 violations found

> my-db@1.0.0 lint
> node scripts/harness/lint-flat.mjs

[lint-flat] errors=0 warnings=220 max=220
```

---

## 6. 남은 같은 유형 표 (코드베이스 내 유사 패턴 전수 점검)

| 파일 및 라인 | 현재 패턴 | 판정 및 사유 | 조치 계획 |
| :--- | :--- | :--- | :--- |
| `src/server/analytics/w4/exports.ts:45` | `new Date().toISOString().slice(0, 10)` | 내보내기 파일명 생성용 UTC 날짜 사용. | 이번 계약 범위 밖. 후속 내보내기 개선 계약에서 KST 전환 검토. |
| `src/server/mfg/w4/engines/crp/calcBuckets.ts:7, 10` | `new Date(...).toISOString().slice(0, 10)` | 버킷 날짜 계산 및 문자열 검증용 UTC 왕복. | 정상 (날짜 문자열 형식 검사용 왕복이므로 문제 없음) |
| `src/server/finance/w4/engines/openitem/calc.ts:61` | `new Date(...).toISOString().slice(0, 10)` | 만기일/연체일 형식 검증용 UTC 왕복. | 정상 (문제 없음) |
| `src/server/portal/w4/schemas.ts:34` | `new Date(...).toISOString().slice(0, 10)` | Zod 스키마 날짜 유효성 검사용 UTC 왕복. | 정상 (문제 없음) |
| `src/server/hr/w4/resources/domains/hr_approval_fields.ts:10` | `new Date(...).toISOString().slice(0, 10)` | 필드 유효성 검사용 UTC 왕복. | 정상 (문제 없음) |
| `src/server/scm/w4/validators/inventory_logistics_zod.ts:15` | `new Date(...).toISOString().slice(0, 10)` | Zod 스키마 날짜 유효성 검사용 UTC 왕복. | 정상 (문제 없음) |
| `src/server/mfg/w4/validators/production_planning_zod.ts:34` | `new Date(...).toISOString().slice(0, 10)` | Zod 스키마 날짜 유효성 검사용 UTC 왕복. | 정상 (문제 없음) |
