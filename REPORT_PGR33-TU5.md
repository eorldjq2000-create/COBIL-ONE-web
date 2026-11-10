# REPORT_PGR33-TU5: 수입 관리 화면 및 선적·통관·부대비용 배부·외화정산 v2 연결 보고서

## 1. 개요 (Overview)
- **Task**: PGR33-TU5 — 조사 보고서(`ag-inv-tu/REPORT_AG-INV-TU.md`)의 해당 묶음 절을 그대로 이행
- **Bundle**: 묶음 5: T-U5 — 수입 관리 화면 및 선적·통관·부대비용 배부·외화정산 연결 계약
- **Intent**: 수입 화면의 준비 중 표시를 해소하고 기구현된 v2 전용 통관, 부대비용 배부, 외화 정산 엔드포인트와 100% 결합
- **Owns 파일 목록**:
  - `src/components/trade/imports/ImportCreateModal.tsx`
  - `src/components/trade/imports/ImportShipmentTab.tsx`
  - `src/components/trade/imports/ImportCustomsTab.tsx`
  - `src/components/trade/imports/ImportCostsAndLandedTab.tsx`
  - `src/components/trade/imports/ImportSettlementTab.tsx`
  - `src/app/[lang]/orders/imports/__tests__/imports.ui.test.tsx`
  - `src/app/[lang]/orders/imports/__tests__/landed-costs.ui.test.tsx`
  - `REPORT_PGR33-TU5.md`
- **작업 원칙**: owns 외 파일 수정 0건, BOM 없이 UTF-8 저장, 비밀값 출력 금지, 포그라운드 실행 검증 완료

---

## 2. 사전 실패 시험 확인 (Failing Test Verification)

PLAN.md의 "실패하는 시험 후보"(`should clear customs and allocate landed costs via /api/v2/trade/imports/[id]/customs and allocate`)를 `src/app/[lang]/orders/imports/__tests__/landed-costs.ui.test.tsx`에 선행 작성하고, 컴포넌트 수정 전에 실행하여 실패를 확인하였습니다.
목은 경로, 메서드, `x-company-id` 헤더가 모두 일치할 때만 200 응답을 반환하도록 엄격히 구성하였습니다.

### 실행 명령
```bash
npx vitest run "src/app/[lang]/orders/imports/__tests__/landed-costs.ui.test.tsx" -c vitest.ui.config.mts
```

### 실패 원문 로그
```text
 RUN  v4.1.12 A:/lanes/pgr33-tu5

(node:49536) ExperimentalWarning: localStorage is not available because --localstorage-file was not provided.
(Use `node --trace-warnings ...` to show where the warning was created)
 ❯ src/app/[lang]/orders/imports/__tests__/landed-costs.ui.test.tsx (2 tests | 1 failed) 1232ms
     × should clear customs and allocate landed costs via /api/v2/trade/imports/[id]/customs and allocate 1038ms

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  src/app/[lang]/orders/imports/__tests__/landed-costs.ui.test.tsx > ImportCostsAndLandedTab UI (v2) > should clear customs and allocate landed costs via /api/v2/trade/imports/[id]/customs and allocate
AssertionError: expected null not to be null

Ignored nodes: comments, script, style
<html>
  <head />
  <body>
    <div>
      <div
        class="p-5 border rounded-lg space-y-4"
      >
        <h3
          class="font-bold"
        >
          수입 통관 신고
        </h3>
        <ul>
          <li>
            등록된 통관 신고가 없습니다.
          </li>
        </ul>
        <p
          role="status"
        >
          통관 정보 등록 중 오류가 발생했습니다.
        </p>
        <form
          class="space-y-3"
        >
          <label
            class="block space-y-1"
          >
            <span>
              수입신고번호
            </span>
            <input
              class="w-full min-h-[44px] px-3 border rounded"
              required=""
              type="text"
              value="12345-26-100001U"
            />
          </label>
          <label
            class="block space-y-1"
          >
            <span>
              신고일
            </span>
            <input
              class="w-full min-h-[44px] px-3 border rounded"
              required=""
              type="date"
              value="2026-11-10"
            />
          </label>
          <label
            class="block space-y-1"
          >
            <span>
              HS 코드
            </span>
            <input
              class="w-full min-h-[44px] px-3 border rounded"
              type="text"
              value=""
            />
          </label>
          <label
            class="block space-y-1"
          >
            <span>
              신고금액 (원)
            </span>
            <input
              class="w-full min-h-[44px] px-3 border rounded"
              inputmode="numeric"
              required=""
              type="text"
              value="5000000"
            />
          </label>
          <button
            class="min-h-[44px] px-4 border rounded"
            type="submit"
          >
            통관 신고 저장
          </button>
        </form>
        <p
          class="p-4 border rounded-lg text-sm text-gray-600"
          role="status"
        >
          관세청 조회·세액 상세·통관 상태 확정은 준비 중입니다.
        </p>
      </div>
    </div>
  </body>
</html>
 ❯ src/app/[lang]/orders/imports/__tests__/landed-costs.ui.test.tsx:164:30
    162|
    163|     await waitFor(() => {
    164|       expect(customsRes).not.toBeNull();
       |                              ^
    165|       expect(customsRes!.status).toBe(200);
    166|       expect(customsRes!.body.status).toBe('CUSTOMS_CLEARED');
 ❯ runWithExpensiveErrorDiagnosticsDisabled ../pgr6-ui0/node_modules/@testing-library/dom/dist/config.js:47:12
 ❯ checkCallback ../pgr6-ui0/node_modules/@testing-library/dom/dist/wait-for.js:124:77
 ❯ Timeout.checkRealTimersCallback ../pgr6-ui0/node_modules/@testing-library/dom/dist/wait-for.js:118:16

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/1]⎯


 Test Files  1 failed (1)
      Tests  1 failed | 1 passed (2)
   Start at  12:48:20
   Duration  7.47s (transform 326ms, setup 0ms, import 1.56s, tests 1.23s, environment 3.98s)
```

---

## 3. 구현 내용 (Implementation Details)

### 1) `ImportCreateModal.tsx`
- 준비중 안내 문구인 `<TradePending t={t} message="발주·품목·환율·B/L·도착예정일 연결은 준비 중입니다." />` 제거
- 미사용 `TradePending` import 정리
- 선적 생성 폼 정상 유지

### 2) `ImportShipmentTab.tsx`
- 준비중 안내 문구인 `<TradePending t={t} message="발주·품목·B/L 연결과 선적 이후 처리는 준비 중입니다." />` 제거
- `PLANNED` 상태의 선적 건에 대해 `SHIPPED` 상태로 전환하는 선적 완료 처리 액션 연동:
  - `POST /api/v2/r/import-shipments/[id]/transition` (`action: 'transition'`, `{ from: 'PLANNED', to: 'SHIPPED' }`)
  - 완료 시 `onUpdate` 콜백 호출 및 상태 메시지 제공

### 3) `ImportCustomsTab.tsx`
- 준비중 안내 문구인 `<TradePending t={t} message="관세청 조회·세액 상세·통관 상태 확정은 준비 중입니다." />` 제거
- 범용 자원 등록 대신 전용 통관 엔드포인트 `POST /api/v2/trade/imports/[id]/customs` 연결:
  - `v2Mutate`를 통해 `declaration_no`, `declared_on`, `hs_code`, `customs_amount_krw`, `row_version` 전달
  - 요청 시 `Idempotency-Key`, `x-company-id` 헤더 자동 주입
  - 통관 완료 시 선적 상태가 `CUSTOMS_CLEARED`로 전이되며 `onUpdate`를 통해 상위 화면에 갱신 전달

### 4) `ImportCostsAndLandedTab.tsx`
- 준비중 안내 문구인 `<TradePending t={t} message="부대비용 배부 계산·입고원가 반영은 준비 중입니다." />` 제거
- 부대비용 등록(`POST /api/v2/r/landed-costs`) 유지
- 전용 입고원가 배부 실행 엔드포인트 `POST /api/v2/trade/imports/[id]/allocate` 연동:
  - `v2Mutate`를 통해 `landed_cost_id`, `lines` 및 `row_version` 전달
  - 배부 완료 시 선적 상태가 `RECEIVED`로 전이되며 `onUpdate` 호출 및 상태 메시지 렌더링

### 5) `ImportSettlementTab.tsx`
- 순수 stub 및 `<TradePending t={t} message="외화 결제·외환차손익 전표 발행은 준비 중입니다." />` 제거
- 전용 외화 결제 실행 엔드포인트 `POST /api/v2/trade/imports/[id]/settle` 연동:
  - 통화코드, 외화 결제금액, 환율, 환율 고시처, 기준일, 결제일자 입력 폼 구현
  - `v2Mutate`를 통한 호출, 완료 시 선적 상태 `SETTLED` 전이 및 `onUpdate` 호출
  - `RECEIVED` 상태에서만 외화 결제 실행 활성화

### 6) `imports.ui.test.tsx` & `landed-costs.ui.test.tsx`
- 계약상 요구된 실패 시험 후보 및 외화 정산 테스트 추가:
  - `should clear customs and allocate landed costs via /api/v2/trade/imports/[id]/customs and allocate`
  - `submits FX settlement via POST /api/v2/trade/imports/[id]/settle when received`
- 가짜 fetch가 요청 내용과 무관하게 성공을 주지 않도록 경로, 메서드, `x-company-id` 헤더를 엄격하게 검증하는 mock 구현

---

## 4. 최종 검증 결과 (Verification Results)

### 1) TypeScript 타입 검사 (`npx tsc --noEmit`)
```text
exit code: 0 (타입 오류 0건)
```

### 2) 관련 UI 단위 테스트 (`npx vitest run src/app/[lang]/orders/imports/__tests__/ -c vitest.ui.config.mts`)
```text
 RUN  v4.1.12 A:/lanes/pgr33-tu5

 Test Files  2 passed (2)
      Tests  5 passed (5)
   Start at  12:57:16
   Duration  14.24s (transform 569ms, setup 0ms, import 3.41s, tests 780ms, environment 8.32s)
```

### 3) 하네스 가드 검증
- `node scripts/harness/modal-portal-guard.mjs`:
  ```text
  [Modal Portal] PASS: 1381 files scanned, 0 unportaled modal elements (allowed baseline: 8 in 7 files)
  exit code: 0
  ```
- `node scripts/harness/view-inline-guard.mjs`:
  ```text
  PASS view-inline guard: 0 violations found
  exit code: 0
  ```
- `node scripts/harness/line-guard.mjs`:
  ```text
  [Line Guard] 200줄 초과 파일 개수: 0 (기준선: 0)
  [Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
  exit code: 0
  ```

---

## 5. 변경 파일 목록 및 줄 수 확인 (Line Count Checklist)

모든 파일은 기준선 199줄(line-guard) 이하를 엄격히 준수합니다.

| 파일명 | 줄 수 | 판정 |
|---|---|---|
| `src/components/trade/imports/ImportCreateModal.tsx` | 61줄 | PASS (<199) |
| `src/components/trade/imports/ImportShipmentTab.tsx` | 69줄 | PASS (<199) |
| `src/components/trade/imports/ImportCustomsTab.tsx` | 90줄 | PASS (<199) |
| `src/components/trade/imports/ImportCostsAndLandedTab.tsx` | 180줄 | PASS (<199) |
| `src/components/trade/imports/ImportSettlementTab.tsx` | 168줄 | PASS (<199) |
| `src/app/[lang]/orders/imports/__tests__/imports.ui.test.tsx` | 181줄 | PASS (<199) |
| `src/app/[lang]/orders/imports/__tests__/landed-costs.ui.test.tsx` | 188줄 | PASS (<199) |
| `REPORT_PGR33-TU5.md` | 산출물 | PASS |

- owns 밖 파일 수정: 0건
- 커밋 수행: 없음 (PLAN/지시 준수)
