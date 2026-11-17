---
intent: "PGR91-HARNESSFIX: 전체 하네스에서 이번 결제 작업과 무관하게 깨진 시험 2건(날짜를 박아 둔 자금 예측 시험, 앞 시험의 가짜 응답이 넘어오는 토큰 견적 화면 시험)을 원인대로 고치고, 자금 예측 기준일을 UTC 가 아닌 KST 로 바꾼다"
risk: low
base: 4f1ce045
bundle: "배포 전 전체 하네스를 막는 시험 2건과 그 원인 코드 1줄 — 진행 중인 다른 계약이 없어(PGR88B 는 사장님 결정 대기) 묶을 곳이 없고, 하네스가 녹색이어야 배포 계약을 시작할 수 있다"
owns:
  - tests/pg/w4_f_tax_assets.test.ts
  - src/app/[lang]/settings/billing/components/__tests__/tokenQuoteSummary.ui.test.tsx
  - src/server/finance/w4/treasury.ts
  - REPORT_PGR91-HARNESSFIX.md
owns_source: "클로드 조사(4f1ce045). 자금 예측은 flow_date 가 기준일 이상인 항목만 돌려주는데(src/server/finance/w4/treasury.ts:72-73) 시험은 항목 날짜를 2026-11-15·2026-11-20 으로 박아 두어(tests/pg/w4_f_tax_assets.test.ts:132-133) 11-16 부터 1건만 남아 :143 이 실패한다. 기준일 기본값은 treasury.ts:52 의 toISOString(UTC)이라 KST 오전 9시 전에는 하루 전 날짜가 된다. 토큰 견적 화면 시험은 :23 beforeEach 가 vi.clearAllMocks() 만 불러 U5(:92-102, isCharging 이라 견적 요청 전에 끝남)가 넣은 mockResolvedValueOnce 가 남고, 다음 시험 :104 가 그 값(cheaperQuantity null)을 받아 버튼을 못 찾는다(단독 실행하면 통과)."
tests_checked:
  - "treasury.ts 의 기준일을 쓰는 시험은 tests/pg/w4_f_tax_assets.test.ts 의 FORECAST·SUMMARY 호출뿐(grep 'finance/treasury'). tokenQuoteSummary.ui.test.tsx 는 TokenQuoteSummary.tsx 하나만 그린다. 둘 다 verify 에 넣는다"
verify: npx tsc --noEmit -p . && npx vitest run -c vitest.pg.config.mts tests/pg/w4_f_tax_assets.test.ts && npx vitest run -c vitest.ui.config.mts src/app/[lang]/settings/billing/components/__tests__/tokenQuoteSummary.ui.test.tsx && node scripts/harness/kst-guard.mjs && node scripts/harness/line-guard.mjs && node scripts/harness/modal-portal-guard.mjs && node scripts/harness/view-inline-guard.mjs && npm run lint
attempt: 1
open:
  - none
---

# PGR91-HARNESSFIX — 하네스를 막는 시험 2건과 자금 예측 KST

## 확정 사실

- src/server/finance/w4/treasury.ts:52 `const asOf = input.as_of_date ?? new Date().toISOString().slice(0, 10);` — UTC 날짜. :72-73 예측 항목은 `flow_date >= $2`(asOf) 만 돌려준다. :35 `as_of_date: date.optional()` 이라 조회에서 기준일을 받을 수 있다.
- tests/pg/w4_f_tax_assets.test.ts:122 시험 `'creates cash flow plans and provides treasury forecasts'` 는 :132-133 항목 날짜가 2026-11-15·2026-11-20 이고 :141 은 기준일 없이 `finance/treasury?kind=FORECAST` 를 부른다 → 오늘이 11-16 이후면 :143 `timeline.length >= 2` 가 1 로 실패.
- src/lib/kst.ts:35 `toKstDateString(date = new Date())` 가 KST 'YYYY-MM-DD' 를 돌려준다(이미 있는 도우미).
- src/app/[lang]/settings/billing/components/__tests__/tokenQuoteSummary.ui.test.tsx:23 `beforeEach(() => { vi.clearAllMocks(); });` — clearAllMocks 는 호출 기록만 지우고 `mockResolvedValueOnce` 대기열은 남긴다. U5(:92-102)는 `isCharging={true}` 로 '결제 진행 중...' 버튼을 바로 찾고 끝나, 디바운스 타이머가 돌기 전에 언마운트되어 자기 Once 값을 쓰지 않는다. 다음 시험 :104 `'모바일 터치 크기: ...'` 는 그 남은 값(cheaperQuantity null)을 먼저 받아 '5,000개로 바꾸기' 버튼이 없다. `-t "모바일"` 단독 실행은 통과(클로드 확인).

## 할 일

### §0 실패 확인

verify 의 PG·UI 두 명령을 먼저 돌려 `w4_f_tax_assets` 1건·`tokenQuoteSummary` 1건 실패를 보고서에 적는다.

### §1 `src/server/finance/w4/treasury.ts`

- :52 를 `const asOf = input.as_of_date ?? toKstDateString();` 로 바꾸고 `import { toKstDateString } from '@/lib/kst';` 를 더한다. 그 밖의 줄은 바꾸지 마라.

### §2 `tests/pg/w4_f_tax_assets.test.ts`

- :141 의 조회 경로만 `'finance/treasury?kind=FORECAST&as_of_date=2026-11-01'` 로 바꾼다. :132-133 항목 날짜와 :143 단언(`toBeGreaterThanOrEqual(2)`)은 그대로 둔다. 기준일을 고정해 날짜가 지나도 두 항목이 모두 예측에 들어가게 하는 것이다.
- 응답의 `as_of_date` 가 `'2026-11-01'` 인지 단언 1줄을 :143 바로 아래에 더한다: `expect(forecastJson.as_of_date).toBe('2026-11-01')` — 이를 위해 :143 의 `await forecastRes.json()` 을 `const forecastJson = await forecastRes.json();` 로 한 번 받아 두 단언에서 쓴다.

### §3 `tokenQuoteSummary.ui.test.tsx`

- :23 을 `beforeEach(() => { vi.clearAllMocks(); mockV2Fetch.mockReset(); });` 로 바꾼다. 다른 줄은 바꾸지 마라.

### §4 보고서·커밋

`REPORT_PGR91-HARNESSFIX.md`: §0 실패, 고친 뒤 두 파일 결과(시험 이름별), verify 꼬리 20줄, 남은 같은 유형 표(src/server/analytics/w4/exports.ts:45 내보내기 파일명 날짜가 UTC — 이번엔 고치지 않음. 나머지 6곳 engines/crp/calcBuckets.ts:7·:10, engines/openitem/calc.ts:61, portal/w4/schemas.ts:34, resources/domains/hr_approval_fields.ts:10, inventory_logistics_zod.ts:15, production_planning_zod.ts:34 는 날짜 문자열 형식 검사용 UTC 왕복이라 문제 없음). 커밋 1개: `fix(test): PGR91 날짜 고정 자금 예측 시험·토큰 견적 시험 격리, 자금 예측 기준일 KST`.

## 허용

- treasury.ts 의 import 1줄 추가.

## 금지

- 시험 단언을 지우거나 완화하거나 skip 하지 마라(w4_f_tax_assets.test.ts:143 의 `>= 2` 그대로).
- 항목 날짜(w4_f_tax_assets.test.ts:132-133)를 오늘 기준 상대 날짜로 바꾸지 마라 — 기준일 고정으로 푼다.
- TokenQuoteSummary.tsx(화면 코드)를 고치지 마라 — 원인은 시험 격리다.
- 보고서 표의 7곳(exports.ts:45 포함)은 고치지 마라(보고서에 적기만).
- npm install 금지. 하네스·시험은 포그라운드로만 돌린다.
