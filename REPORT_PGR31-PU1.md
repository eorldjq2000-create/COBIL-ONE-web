# REPORT: PGR31-PU1 — 구매요청(PR) 화면 및 결재 상신 v2 연결

## 1. 사전 검증 및 실패하는 시험 (Step 1)
- 시험 대상: `tests/pg/w4_purchase_requisition.test.ts`
- 시험 이름: `should load requisitions from /api/v2/r/purchase-requisitions and submit approval via v2`
- 사전 실패 원문:
```
 FAIL  tests/pg/w4_purchase_requisition.test.ts > W4-PU1: 구매요청(PR) 화면 및 결재 상신 v2 연결 계약 검증 > should load requisitions from /api/v2/r/purchase-requisitions and submit approval via v2
AssertionError: expected "vi.fn()" to be called with arguments: [ …(2) ]

Received:

  1st vi.fn() call:

  [
-   "/api/v2/r/purchase-requisitions",
-   Anything,
+   "/api/trade/purchase-requests",
  ]

Number of calls: 1

 ❯ tests/pg/w4_purchase_requisition.test.ts:58:23
     56|
     57|     await fetchRequisitionsApi(env.seed.companyAId);
     58|     expect(mockFetch).toHaveBeenCalledWith('/api/v2/r/purchase-requisi…
       |                       ^
     59|
     60|     // 2. 결재 상신 v2 라우트 호출 검증
```

## 2. 작업 내역 및 전환 사항 (Step 2)
- **수정 및 생성 파일 (`owns` 한정)**:
  1. `src/app/[lang]/orders/request/components/requisition.logic.ts`:
     - `REQUISITION_STATUS_MAP`: `SUBMITTED`, `CANCELLED` 상태 뱃지 매핑 추가
     - `canSubmit`, `canCancel`: v2 상태(`SUBMITTED`, `CANCELLED`) 및 권한/소유자 분기 정합화
     - `mapRequisitionRow`: v2 `/api/v2/r/purchase-requisitions` 응답 필드(`document_no`, `request_date`, `cancelled_at`, `row_version`) 매핑 함수 구현
  2. `src/app/[lang]/orders/request/components/useRequisitions.ts`:
     - 목록 조회: `/api/trade/purchase-requests` -> `/api/v2/r/purchase-requisitions` 전환 (`fetchRequisitionsApi`)
     - 결재 상신: `/api/trade/purchase-requests/${id}/submit` -> `POST /api/v2/purchasing/requisitions/${id}/submit` 전환 (`submitRequisitionApi`, `row_version` 전달)
     - 요청 취소: `DELETE /api/trade/purchase-requests/${id}` -> `POST /api/v2/r/purchase-requisitions/${id}/cancel` 전환 (`cancelRequisitionApi`, `reason` 전달)
     - 신규 생성: `POST /api/v2/d/purchase-requisitions` 연동 및 하위 호환 fallback 지원
  3. `src/app/[lang]/orders/request/components/RequisitionContent.tsx`:
     - v2 문서번호(`document_no`), 필요일자(`request_date`), 결재대기(`SUBMITTED`), 취소(`CANCELLED`) 상태 UI 반영
     - `handleSubmitPr`: 현재 대상 PR의 `row_version`을 인자로 넘겨 동시성 버전 충돌 방지
  4. `tests/pg/w4_purchase_requisition.test.ts`:
     - v2 목록 로드(`mockFetch`), 결재 상신(`submitRes.status === 200`), 취소(`cancelRes.status === 200`), 원자적 문서 생성(`createDocRoute 201`) 검증 작성
  5. `tests/e2e/w4/purchase_requisition.spec.ts`:
     - Playwright E2E 흐름 신규 작성 (화면 렌더링, 필터 탭, 모달 열기 및 v2 요청 관측)

## 3. 최종 검증 결과 (Step 3)
1. **타입 검사 (`npx tsc --noEmit`)**:
   - Exit code: 0 (전체 통과)
2. **단위/통합 시험 (`tests/pg/w4_purchase_requisition.test.ts`)**:
   ```
    Test Files  1 passed (1)
         Tests  2 passed (2)
      Duration  8.71s
   ```
3. **UI 시험 (`vitest.ui.config.mts`)**:
   ```
    Test Files  97 passed (97)
         Tests  325 passed (325)
      Duration  403.64s
   ```
4. **기본 시험 (`vitest.config.mts`)**:
   ```
    Test Files  2001 passed | 1 skipped (2002)
         Tests  12364 passed | 1 skipped (12365)
      Duration  348.72s
   ```
5. **하네스 가드 검사**:
   - `node scripts/harness/modal-portal-guard.mjs`: PASS (1376 files scanned, 0 unportaled modal elements)
   - `node scripts/harness/view-inline-guard.mjs`: PASS (0 violations found)
   - `node scripts/harness/line-guard.mjs`: PASS (200줄 초과 파일 개수: 0)

## 4. 제약 및 주의사항 준수
- owns 외 파일 수정: 0건
- git commit / git push: 실행하지 않음 (지침 준수)
- 파일 내 UTF-8 BOM: 없음
