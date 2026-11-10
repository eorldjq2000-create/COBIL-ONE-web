# REPORT_PGR38-ID5: 재무/세무/회계 전표 및 무역 LC 멱등키 및 결과 초기화 보호

## 1. 개요
- **목적**: 전표 등록·역분개, 월차 원가 계산, 원천세 신고, 수입 통관·정산 등 쓰기 요청에 고정 멱등키(`Idempotency-Key`)를 도입하여 재시도/중복 클릭 시 서버 중복 실행을 원천 차단하고, 번역 함수 `t` 및 `appUser` 객체 의존성으로 인해 렌더마다 데이터 재조회나 상태 초기화가 반복되던 훅 의존성을 정리.
- **작업 브랜치**: `rebuild/pgr38-id5`
- **소유 파일(`owns`) 내 변경**:
  - `src/hooks/finance/journal/useJournalApi.ts`
  - `src/app/[lang]/finance/journal-entries/components/PostingModeSetting.tsx`
  - `src/app/[lang]/orders/trade-docs/lc/page.tsx`
  - `src/components/costing/MonthlyActualTab.tsx`
  - `src/app/[lang]/hr/withholding/page.tsx`
  - `src/components/trade/imports/ImportCustomsTab.tsx`
  - `src/components/trade/imports/ImportSettlementTab.tsx`
  - `src/lib/v2/__tests__/idem_b5.ui.test.tsx` (신규 작성)
  - `REPORT_PGR38-ID5.md` (본 보고서)

---

## 2. 사전 실패 시험 실행 원문 (TDD 검증)
`src/lib/v2/__tests__/idem_b5.ui.test.tsx` 작성 후 수정 전 기존 코드 베이스에서 실행하여 실패를 직접 확인한 원문:

```
 RUN  v4.1.12 A:/lanes/pgr38-id5

(node:49016) ExperimentalWarning: localStorage is not available because --localstorage-file was not provided.
(Use `node --trace-warnings ...` to show where the warning was created)
 ❯ src/lib/v2/__tests__/idem_b5.ui.test.tsx (3 tests | 3 failed) 5126ms
       × (a) 첫 호출 실패 시 재시도해도 동일 Idempotency-Key 유지, (b) 성공 후 새 작업은 다른 키 발급, (c) 키 비어있지 않음 98ms
       × (a) 첫 호출 실패 시 재시도해도 동일 Idempotency-Key 유지, (b) 성공 후 새 작업은 다른 키 발급, (c) 키 비어있지 않음 26ms
       × (d) 같은 props 로 다시 렌더해도 조회 fetch 호출 수가 늘지 않는다 5001ms

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 3 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  src/lib/v2/__tests__/idem_b5.ui.test.tsx > PGR38-ID5: 멱등키 고정 및 의존성 보호 (idem_b5) > 호출부 1: MonthlyActualTab (/api/v2/engines/costing/run) > (a) 첫 호출 실패 시 재시도해도 동일 Idempotency-Key 유지, (b) 성공 후 새 작업은 다른 키 발급, (c) 키 비어있지 않음
AssertionError: expected 'cef4ccc4-b06c-469d-be43-dd8157538b04' to be 'a64d0278-085b-4953-a377-ff944d4ec9d2' // Object.is equality

Expected: "a64d0278-085b-4953-a377-ff944d4ec9d2"
Received: "cef4ccc4-b06c-469d-be43-dd8157538b04"

 ❯ src/lib/v2/__tests__/idem_b5.ui.test.tsx:145:20
    143|
    144|       // (a) 첫 호출이 실패(ok:false)한 뒤 다시 누르면 두 요청의 Idempotency-Key 가 같다
    145|       expect(key2).toBe(key1);
       |                    ^
    146|
    147|       // 3. 성공 후 세 번째 클릭 (새 작업)

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/3]⎯

 FAIL  src/lib/v2/__tests__/idem_b5.ui.test.tsx > PGR38-ID5: 멱등키 고정 및 의존성 보호 (idem_b5) > 호출부 2: WithholdingPage (/api/v2/engines/withholding/filing/run) > (a) 첫 호출 실패 시 재시도해도 동일 Idempotency-Key 유지, (b) 성공 후 새 작업은 다른 키 발급, (c) 키 비어있지 않음
AssertionError: expected 'f3621663-56b3-4af6-babb-1f2caf7cabf1' to be '78821256-089c-43f6-b050-c8da269d6ea5' // Object.is equality

Expected: "78821256-089c-43f6-b050-c8da269d6ea5"
Received: "f3621663-56b3-4af6-babb-1f2caf7cabf1"

 ❯ src/lib/v2/__tests__/idem_b5.ui.test.tsx:240:20
    238|
    239|       // (a) 첫 호출이 실패(ok:false)한 뒤 다시 누르면 두 요청의 Idempotency-Key 가 같다
    240|       expect(key2).toBe(key1);
       |                    ^
    241|
    242|       // 3. 성공 후 세 번째 클릭 (새 작업)

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[2/3]⎯

 FAIL  src/lib/v2/__tests__/idem_b5.ui.test.tsx > PGR38-ID5: 멱등키 고정 및 의존성 보호 (idem_b5) > 의존성 보호: PostingModeSetting (/api/finance/settings/posting-mode) > (d) 같은 props 로 다시 렌더해도 조회 fetch 호출 수가 늘지 않는다
Error: Test timed out in 5000ms.
If this is a long-running test, pass a timeout value as the last argument or configure it globally with "testTimeout".
 ❯ src/lib/v2/__tests__/idem_b5.ui.test.tsx:266:5
    264|
    265|   describe('의존성 보호: PostingModeSetting (/api/finance/settings/posting-…
    266|     it('(d) 같은 props 로 다시 렌더해도 조회 fetch 호출 수가 늘지 않는다', async () => {
       |     ^
    267|       fetchMock.mockImplementation(async (input) => {
    268|         const url = String(input);

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[3/3]⎯


 Test Files  1 failed (1)
      Tests  3 failed (3)
   Start at  21:31:35
   Duration  7.06s (transform 153ms, setup 0ms, import 533ms, tests 5.13s, environment 1.05s)
```

---

## 3. 고친 호출부 및 훅 내역

| 대상 구분 | 파일:실제 줄 | 변경 전 | 변경 후 |
|---|---|---|---|
| 멱등키 (POST) | `src/app/[lang]/hr/withholding/page.tsx:24-38` | `v2Fetch` 기본 호출로 매 호출마다 새 `randomUUID()` 발급 | `idemRef`로 서명(`method, path, body`) 대조 및 고정 키 전달, 성공 시에만 `idemRef.current = null` 초기화 |
| 멱등키 (POST) | `src/components/costing/MonthlyActualTab.tsx:78-90` | `v2Fetch` 기본 호출로 매 호출마다 새 `randomUUID()` 발급 | `idemRef`로 서명 대조 및 고정 키 전달, 성공 시에만 `idemRef.current = null` 초기화 |
| 멱등키 (POST) | `src/components/trade/imports/ImportCustomsTab.tsx:45-64` | `headers: { 'Idempotency-Key': crypto.randomUUID() }`로 매번 새 키 생성 | `idemRef`로 서명 대조 및 고정 키 전달, 성공 시에만 `idemRef.current = null` 초기화 |
| 멱등키 (POST) | `src/components/trade/imports/ImportSettlementTab.tsx:53-72` | `headers: { 'Idempotency-Key': crypto.randomUUID() }`로 매번 새 키 생성 | `idemRef`로 서명 대조 및 고정 키 전달, 성공 시에만 `idemRef.current = null` 초기화 |
| 멱등키 (POST) | `src/hooks/finance/journal/useJournalApi.ts:40-58` | `uploadJournalEntries`에서 매번 `crypto.randomUUID()` 발급 | `uploadIdemRef`로 서명 대조 및 고정 키 전달, `res.ok` 시에만 null 초기화 |
| 멱등키 (POST) | `src/hooks/finance/journal/useJournalApi.ts:126-150` | `handleReverse`에서 매번 `crypto.randomUUID()` 발급 | `reverseIdemRef`로 서명 대조 및 고정 키 전달, `res.ok` 시에만 null 초기화 |
| 의존성 (`useEffect`) | `src/app/[lang]/finance/journal-entries/components/PostingModeSetting.tsx:48-51` | `useEffect(..., [isOpen, t])` (t 변경마다 fetch 재호출 및 무한 루프 위험) | `tRef = useRef(t); tRef.current = t;` 적용, `tRef.current` 사용 및 의존성 `[isOpen]`으로 축소 |
| 의존성 (`useCallback`) | `src/app/[lang]/orders/trade-docs/lc/page.tsx:50` | `closeForm = useCallback(..., [t])` | `tRef.current` 사용 및 의존성 `[]`로 축소 |
| 의존성 (`useCallback`) | `src/app/[lang]/orders/trade-docs/lc/page.tsx:56` | `handleDelete = useCallback(..., [lc, t])` | `tRef.current` 사용 및 의존성 `[lc]`로 축소 |
| 의존성 (`useMemo`) | `src/app/[lang]/orders/trade-docs/lc/page.tsx:27-32` | `access = useMemo(..., [appUser])` (객체 참조 변경 시 불필요한 재계산) | `role, canWriteSales, canManageWarehouse, canViewSales` 원시 불리언/문자열 추출 후 의존성 주입 |

---

## 4. 시험 파일별 `expect` 수 전후 대조

| 시험 파일 | 변경 전 expect 수 | 변경 후 expect 수 | 비고 |
|---|---|---|---|
| `src/hooks/__tests__/fu1LedgerJournal.test.ts` | 6 | 6 | 기존 단언 유지, 그대로 통과 |
| `src/hooks/finance/useJournalEntries.v2.test.ts` | 15 | 15 | 기존 단언 유지, 그대로 통과 |
| `src/app/[lang]/orders/trade-docs/__tests__/lc.ui.test.tsx` | 8 | 8 | 기존 단언 유지, 그대로 통과 |
| `src/app/[lang]/orders/trade-docs/__tests__/trade-realtime.ui.test.tsx` | 3 | 3 | 기존 단언 유지, 그대로 통과 |
| `src/app/[lang]/production/costing/__tests__/costing.ui.test.tsx` | 13 | 13 | 기존 단언 유지, 그대로 통과 |
| `src/app/[lang]/production/costing/__tests__/costingError.ui.test.tsx` | 8 | 8 | 기존 단언 유지, 그대로 통과 |
| `src/components/production/__tests__/costing_subcontract.ui.test.tsx` | 11 | 11 | 기존 단언 유지, 그대로 통과 |
| `src/app/[lang]/orders/imports/__tests__/landed-costs.ui.test.tsx` | 10 | 10 | 기존 단언 유지, 그대로 통과 |
| `src/lib/v2/__tests__/idem_b5.ui.test.tsx` | 0 (신규) | 16 | 신규 작성 (3개 테스트, 16개 검증) |

---

## 5. 검증 결과 요약

### 5-1. 신규 멱등키·의존성 검증 (`idem_b5.ui.test.tsx`)
```
 RUN  v4.1.12 A:/lanes/pgr38-id5

 Test Files  1 passed (1)
      Tests  3 passed (3)
   Duration  1.72s
```

### 5-2. 관련 단위 및 UI 테스트 전수 통과
- `fu1LedgerJournal.test.ts`, `useJournalEntries.v2.test.ts`: 2 passed (8 tests)
- `lc.ui.test.tsx`, `trade-realtime.ui.test.tsx`, `costing.ui.test.tsx`, `costingError.ui.test.tsx`, `costing_subcontract.ui.test.tsx`, `landed-costs.ui.test.tsx`: 6 passed (20 tests)

### 5-3. 정적 타입 및 가드 검증
- `npx tsc --noEmit`: 0 오류 (Exit Code 0)
- `node scripts/harness/modal-portal-guard.mjs`: `[Modal Portal] PASS: 1405 files scanned, 0 unportaled modal elements` (Exit Code 0)
- `node scripts/harness/view-inline-guard.mjs`: `PASS view-inline guard: 0 violations found` (Exit Code 0)
- `node scripts/harness/line-guard.mjs`: `[Line Guard] 200줄 초과 파일 개수: 0 (기준선: 0) PASS` (Exit Code 0)

---

## 6. 결론
계약(`PLAN.md`)에 명시된 6개 멱등키 호출부와 4개 훅 의존성 항목을 모두 정밀 수정하였으며, TDD 원칙에 따라 실패 시험 기록 후 전원 통과를 확인하였습니다. `owns` 외부 파일 수정 0건, 커밋 및 푸시 미실행, 200줄 래칫 검사 0건 초과로 모든 요구사항을 완수하였습니다.
