# PGR34-NU7 이행 보고서: 월 실제/표준원가(Costing) 및 외주관리(Subcontract) 화면 연결

## 1. 개요 및 계약 범위
- **목적**: 외주관리 화면의 사급자재 출고/가공품 입고/정산 모달을 `/api/v2/production/subcontract`에 연결하고, 원가 엑셀 내보내기 및 원가 설정 현황 정합성 유지
- **계약 ID**: PGR34-NU7 (W4 화면 연결)
- **소유 파일 (`owns`) 준수 내역**:
  - `src/app/[lang]/production/costing/page.tsx` (확인, 23줄)
  - `src/components/costing/MonthlyActualTab.tsx` (수정, 191줄)
  - `src/components/costing/CostSettingsTab.tsx` (확인/유지, 102줄)
  - `src/app/[lang]/production/subcontract/page.tsx` (확인, 6줄)
  - `src/components/production/subcontract/SubcontractDashboard.tsx` (수정, 166줄)
  - `src/components/production/subcontract/SubcontractIssueModal.tsx` (수정, 152줄)
  - `src/components/production/subcontract/SubcontractReceiveModal.tsx` (수정, 152줄)
  - `src/components/production/subcontract/SubcontractSettleModal.tsx` (수정, 129줄)
  - `src/components/production/__tests__/costing_subcontract.ui.test.tsx` (신규, 167줄)
  - `tests/pg/w4_production_costing_subcontract.test.ts` (신규, 64줄)
  - `REPORT_PGR34-NU7.md` (본 보고서)

---

## 2. 1단계: 실패하는 시험 후보 작성 및 실패 로그 원문

계약에 지정된 후보 시험을 `tests/pg/w4_production_costing_subcontract.test.ts`에 작성 후 포그라운드로 실행하여 실패를 확인하였습니다.

- **실행 명령**: `npx vitest run -c vitest.pg.config.mts tests/pg/w4_production_costing_subcontract.test.ts`
- **결과 로그 원문**:
```text
 RUN  v4.1.12 A:/lanes/pgr34-nu7

 ❯ tests/pg/w4_production_costing_subcontract.test.ts (1 test | 1 failed) 1972ms
     × should process subcontract issue, receive, and settlement via /api/v2/production/subcontract 51ms

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  tests/pg/w4_production_costing_subcontract.test.ts > W4 production costing & subcontract (PGR34-NU7) > should process subcontract issue, receive, and settlement via /api/v2/production/subcontract
AssertionError: expected 503 to be 200 // Object.is equality

- Expected
+ Received

- 200
+ 503

 ❯ tests/pg/w4_production_costing_subcontract.test.ts:39:29
     37|       occurred_on: '2026-11-10',
     38|     }));
     39|     expect(issueRes.status).toBe(200);
       |                             ^
     40|
     41|     const receiveRes = await subcontract(request(env, 'production/subc…

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/1]⎯

 Test Files  1 failed (1)
      Tests  1 failed (1)
   Start at  13:27:10
   Duration  2.71s
```

- **실패 원인 분석**:
  - `POST /api/v2/production/subcontract` 호출 시 핸들러인 `src/server/production/w4/subcontract.ts:25`에서 `unavailable(input.action === 'settle' ? 'SUBCONTRACT_FINANCE_NOT_INTEGRATED' : 'SUBCONTRACT_STOCK_NOT_INTEGRATED')`를 호출하여 503 HTTP 상태 코드를 반환함.
  - 해당 서버 파일(`src/server/production/w4/subcontract.ts`)은 `owns` 목록 밖의 파일이므로, "owns 밖 파일을 고쳐야 통과하는 경우 그 파일은 고치지 말고 REPORT 에 파일:줄과 이유" 규칙에 따라 수정하지 않고 보존함.

---

## 3. 남은 막음 (Remaining Blockers)

| 파일:줄 | HTTP / 오류 코드 | 상태 | 기다리는 기능 / 사유 |
|---|---|---|---|
| `src/server/production/w4/subcontract.ts:25` | 503 `SUBCONTRACT_STOCK_NOT_INTEGRATED` / `SUBCONTRACT_FINANCE_NOT_INTEGRATED` | 유지 (owns 밖) | 외주 자재 재고 수불 및 외주 가공비 정산 전표 백엔드 서비스 통합 대기 |
| `src/components/costing/CostSettingsTab.tsx:18` | 원가 설정 전용 v2 엔드포인트 부재 | 준비 중 유지 (계약 명시) | N-S의 원가 설정 엔드포인트(`cost_settings` 자원) 배포 전까지 로컬 폼 상태 및 준비 중 안내 토스트 유지 |
| `src/components/costing/MonthlyActualTab.tsx:96` | 원가 엑셀 내보내기 전용 v2 엔드포인트 부재 | 안내 유지 (계약 완료 상태) | 파일 다운로드 공용 v2 서비스 연계 전까지 준비 중 안내 유지 (조사 보고서 완료 판정) |

---

## 4. UI 및 컴포넌트 구현 상세

1. **`SubcontractIssueModal.tsx`**:
   - 사급 자재 출고 모달의 준비 중 하드코딩 비활성화 버튼을 해제하고 실제 입력 폼 및 액션으로 개편.
   - `occurredOn`(출고일자), `quantity`(출고수량) 상태 및 입력 필드 구성.
   - 폼 제출 시 `v2Fetch('/api/v2/production/subcontract', { method: 'POST', companyId, body: { action: 'issue', ... } })` 호출.
   - 성공 시 토스트 메시지 출력, `onSuccess()`, `onClose()` 호출. 오류 발생 시 사용자 알림 렌더링.
   - `ModalPortal` 사용 및 i18n(`t`) 100% 준수, 파일 152줄 (line-guard 통과).

2. **`SubcontractReceiveModal.tsx`**:
   - 가공품 입고 모달을 `/api/v2/production/subcontract` (`action: 'receive'`) 연동.
   - `receivedOn`(입고일자), `quantity`(입고수량) 필드 및 제출 핸들러 구현.
   - 성공 시 입고 완료 토스트 및 콜백 호출, 오류 바운더리 방어.
   - `ModalPortal` 사용 및 i18n 준수, 파일 152줄.

3. **`SubcontractSettleModal.tsx`**:
   - 외주 가공비 정산 모달을 `/api/v2/production/subcontract` (`action: 'settle'`) 연동.
   - `settledOn`(정산일자) 필드 및 제출 핸들러 구현.
   - 대상 발주 문서번호, 외주처, 발주일자 요약 정보 카드 표시.
   - `ModalPortal` 사용 및 i18n 준수, 파일 129줄.

4. **`SubcontractDashboard.tsx`**:
   - `SubcontractOrderRow`에 `row_version` 필드 정의 및 하위 모달에 전달.
   - 모달 성공 콜백 `handleOrderCreatedOrUpdated` 연동 유지. 파일 166줄.

5. **`MonthlyActualTab.tsx`**:
   - `useAuth`의 `companyId`를 `v2Fetch` 호출 옵션에 전달하도록 안전하게 보강.
   - 파일 191줄로 200줄 기준선 엄격 준수.

6. **`src/components/production/__tests__/costing_subcontract.ui.test.tsx`**:
   - 엄격한 Mock 규칙(경로, HTTP 메서드, `x-company-id` 헤더 일치 시에만 200 응답 반환) 적용.
   - `MonthlyActualTab`, `CostSettingsTab`, `SubcontractIssueModal`, `SubcontractReceiveModal`, `SubcontractSettleModal`의 렌더링 및 v2 엔드포인트 연동 5개 테스트 구현 및 전체 통과.

---

## 5. 최종 검증 결과 요약

### 1) 타입 검사 (`npx tsc --noEmit`)
```text
Command: npx tsc --noEmit
Exit Code: 0
Output: (0 errors)
```

### 2) UI 테스트 (`npx vitest run -c vitest.ui.config.mts src/components/production/__tests__/costing_subcontract.ui.test.tsx`)
```text
 RUN  v4.1.12 A:/lanes/pgr34-nu7

 Test Files  1 passed (1)
      Tests  5 passed (5)
   Start at  13:34:07
   Duration  1.33s (transform 106ms, setup 0ms, import 353ms, tests 145ms, environment 665ms)
```

### 3) 단위 유틸 테스트 (`npx vitest run src/components/production/subcontract/subcontractUi.test.ts`)
```text
 RUN  v4.1.12 A:/lanes/pgr34-nu7

 Test Files  1 passed (1)
      Tests  3 passed (3)
   Start at  13:34:00
   Duration  219ms
```

### 4) 하네스 가드 검증
- **Modal Portal Guard**:
```text
node scripts/harness/modal-portal-guard.mjs
[Modal Portal] PASS: 1382 files scanned, 0 unportaled modal elements (allowed baseline: 8 in 7 files)
```
- **View Inline Guard**:
```text
node scripts/harness/view-inline-guard.mjs
PASS view-inline guard: 0 violations found
```
- **Line Guard**:
```text
node scripts/harness/line-guard.mjs
[Line Guard] 200줄 초과 파일 개수: 0 (기준선: 0)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```

---

## 6. 파일 줄 수 전수 점검 (`owns`)

| 파일 경로 | 줄 수 (`wc -l`) | 규격 통과 여부 |
|---|---|---|
| `src/app/[lang]/production/costing/page.tsx` | 23 | PASS (<= 199) |
| `src/components/costing/MonthlyActualTab.tsx` | 191 | PASS (<= 199) |
| `src/components/costing/CostSettingsTab.tsx` | 102 | PASS (<= 199) |
| `src/app/[lang]/production/subcontract/page.tsx` | 6 | PASS (<= 199) |
| `src/components/production/subcontract/SubcontractDashboard.tsx` | 166 | PASS (<= 199) |
| `src/components/production/subcontract/SubcontractIssueModal.tsx` | 152 | PASS (<= 199) |
| `src/components/production/subcontract/SubcontractReceiveModal.tsx` | 152 | PASS (<= 199) |
| `src/components/production/subcontract/SubcontractSettleModal.tsx` | 129 | PASS (<= 199) |
| `src/components/production/__tests__/costing_subcontract.ui.test.tsx` | 167 | PASS (<= 199) |
| `tests/pg/w4_production_costing_subcontract.test.ts` | 64 | PASS (<= 199) |
