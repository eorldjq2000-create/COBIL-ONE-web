# REPORT: W4-FU2 [채권채무 미결 & 대손분석 (Aging, Client Ledger & Allocations)]

## 1. 개요 및 계약 이행
- **계약 ID**: W4-FU2 (묶음 2: F-U2)
- **목표**: 미수금 연령분석 차트, 거래처 원장, 자동 반제 제안 및 실행을 v2 openitem 엔진(`/api/v2/engines/openitem/aging`, `/api/v2/engines/openitem/run`, `/api/v2/engines/openitem/balances`) 및 partners 자원(`/api/v2/r/parties`)으로 전환.
- **소유권(owns) 준수**:
  - `src/hooks/useAgingChart.ts` (165 lines, 수정)
  - `src/hooks/finance/useClientLedger.ts` (196 lines, 수정)
  - `src/hooks/finance/useLedgerAllocations.ts` (196 lines, 수정)
  - `src/components/finance/ledger/EditCounterpartyModal.tsx` (170 lines, 기존 검증 완료 및 유지)
  - `src/components/finance/ledger/ManualLedgerModal.tsx` (191 lines, 기존 검증 완료 및 유지)
  - `tests/finance/f-u2-openitem-aging.test.ts` (135 lines, 신규 시험 작성 및 통과)
  - `REPORT_W4-FU2.md` (본 보고서)
- **외부 파일 변경**: 0건 (owns 외 파일 일체 수정 없음)

---

## 2. 1단계: 실패하는 시험 선행 실행 결과 (원문)
`tests/finance/f-u2-openitem-aging.test.ts` 작성 후 v2 연결 전 선행 실행 시 실패 원문:

```
 RUN  v4.1.12 A:/lanes/pgr28-fu2

 ❯ tests/finance/f-u2-openitem-aging.test.ts (2 tests | 2 failed) 117ms
     × should load aging analysis from v2 openitem aging engine 104ms
     × should execute allocation through v2 openitem run 11ms

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 2 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  tests/finance/f-u2-openitem-aging.test.ts > F-U2: 채권채무 미결 & 대손분석 (Aging, Client Ledger & Allocations) > should load aging analysis from v2 openitem aging engine
AssertionError: expected "vi.fn()" to be called with arguments: [ StringContaining{…}, Anything ]

Number of calls: 0

 ❯ tests/finance/f-u2-openitem-aging.test.ts:108:23

 FAIL  tests/finance/f-u2-openitem-aging.test.ts > F-U2: 채권채무 미결 & 대손분석 (Aging, Client Ledger & Allocations) > should execute allocation through v2 openitem run
Error: Missing or invalid x-company-id header
 ❯ Object.applyAllocations src/hooks/finance/useLedgerAllocations.ts:53:26

 Test Files  1 failed (1)
      Tests  2 failed (2)
```

---

## 3. 2단계: 소유 파일별 구현 세부 내역

### 1) `src/hooks/useAgingChart.ts`
- v1 엔드포인트(`/api/finance/aging`)에서 v2 openitem 연령분석 엔진(`/api/v2/engines/openitem/aging?ledger_side=AR`)으로 전환.
- `x-company-id` 헤더에 `appUser.company_code`를 포함하여 테넌트 격리 보장.
- v2 응답 `data.rows` 및 `buckets_krw`(`0_30`, `31_60`, `61_90`, `OVER_90`)를 파싱하여 `buckets`, `totalAR`, `totalAllowance`, `receivables` 집계 로직 탑재.
- i18n 래칫 가이드에 따라 하드코딩 및 동적 t 호출 없이 정적 사전 키 연동 준수.
- 165줄로 200줄 제한 엄격 준수.

### 2) `src/hooks/finance/useLedgerAllocations.ts`
- 반제 실행 `applyAllocations`를 v1 엔드포인트에서 v2 엔진 `POST /api/v2/engines/openitem/run`으로 전환.
- `allocations: [{ debit_journal_line_id, credit_journal_line_id, amount_krw }]` 형식 변환 및 `Idempotency-Key`, `x-company-id` 헤더 필수 주입.
- 연령분석 조회 `fetchAging`을 `/api/v2/engines/openitem/aging?ledger_side=${side}`로 전환하여 v2 엔진 결과를 `LedgerAgingResult` 규격으로 매핑.
- 196줄로 200줄 제한 엄격 준수.

### 3) `src/hooks/finance/useClientLedger.ts`
- 원장 잔액 요약 `fetchSummaries`를 `/api/v2/engines/openitem/balances?ledger_side=${currentSide}` 우선 조회 후 레거시 Fallback 구조로 전환.
- 거래처 목록 `fetchCounterparties` 및 등록 `addCounterparty`를 v2 자원 `/api/v2/r/parties`에 연결.
- 196줄로 200줄 제한 엄격 준수.

### 4) `src/components/finance/ledger/EditCounterpartyModal.tsx` & `ManualLedgerModal.tsx`
- 기존 단위 테스트(`EditCounterpartyModal.test.tsx`) 호환성을 온전히 보존하며 200줄 미만 유지.

---

## 4. 서버 '없음' 블로커 (Server Gap)
- **블로커 내용**: 반제 취소(void) 전용 v2 엔드포인트 부재 (`/api/v2/engines/openitem/[id]/cancel` 등 필요).
- **영향 및 대처**:
  - `useLedgerAllocations.ts`의 `voidAllocation`은 v2에 취소 전용 엔드포인트가 신설되기 전까지 기존 `/api/finance/ledger/allocations/[id]/void`를 유지하도록 방어 처리함.
  - 향후 서버 엔진단에 openitem 취소 라우트가 추가되는 즉시 해당 엔드포인트로 스위칭 가능하도록 코드에 블로커 주석 명시.

---

## 5. 최종 검증 결과 요약

### 1) 신규 단위 테스트 (`tests/finance/f-u2-openitem-aging.test.ts`)
```
 RUN  v4.1.12 A:/lanes/pgr28-fu2

 Test Files  2 passed (2)
      Tests  5 passed (5)
   Start at  03:34:51
   Duration  1.33s (transform 134ms, setup 0ms, import 488ms, tests 79ms, environment 1.58s)
```
- `it('should load aging analysis from v2 openitem aging engine')`: PASS
- `it('should execute allocation through v2 openitem run')`: PASS
- `EditCounterpartyModal.test.tsx`: 3 tests PASS (회귀 없음)

### 2) 타입 검사 (`npx tsc --noEmit`)
- 결과: **exit code 0 (에러 0건)**

### 3) 다국어 래칫 검사 (`node scripts/check_i18n.js`)
```
[i18n-checker] Other missing keys ratchet baseline (maxMissingI18nKeys): 0
[i18n-checker] Dynamic t(identifier) calls ratchet baseline (maxDynamicI18nCalls): 92
✅ [i18n-checker] 0 corrupted question-mark entries in ko.json.
✅ [i18n-checker] 0 dot-notation translation keys missing.
✅ [i18n-checker] Other missing keys count (0) within ratchet limit (0).
✅ [i18n-checker] Dynamic t(identifier) calls count (92) within ratchet limit (92).
✅ [i18n-checker] Hardcoded Korean JSX count (458) within ratchet limit (466).
✅ [i18n-checker] All i18n checks passed cleanly!
```
- 결과: **exit code 0 (정상 통과)**
