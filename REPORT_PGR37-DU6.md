# PGR37-DU6 이행 보고서: 메인 대시보드 재고/지표 탭 & 실시간 신호 v2 연결 (묶음 6)

## 1. 개요
- **계약**: `PLAN.md` (PGR37-DU6 / Ponytail /1)
- **목적**: 메인 대시보드의 `Inventory_Lists` onSnapshot, `Items` collectionGroup을 v2 자원 라우트(`/api/v2/r/warehouses`, `/api/v2/r/stock-balances`, `/api/v2/r/items`)로 전환하고, 엑셀 백업 시 `/api/v2/exports` 호출 및 화면 기로드 품목 활용으로 Firestore getDocs 레거시 의존성을 전면 제거.
- **결과**: `npx tsc --noEmit` exit 0, 단위/UI 테스트 전체 pass, 200줄 래칫 및 모달/뷰 가드 전체 pass.

---

## 2. 수정한 파일 목록 및 owns 대조
`PLAN.md`의 `owns` 경계를 100% 준수하여 수정 및 생성되었습니다.

| 파일 경로 | 작업 유형 | owns 포함 여부 | 설명 |
|---|---|---|---|
| `src/app/[lang]/dashboard/components/DashboardContent.tsx` | 수정 | ✅ 포함 | Firebase `auth.signOut()` 제거 및 `@/lib/v2/auth`의 `signOut()`으로 Supabase Auth 전환 |
| `src/hooks/mydb-dashboard/useDashboardLists.ts` | 수정 | ✅ 포함 | Firestore `Inventory_Lists` 직접 onSnapshot 제거 및 `v2Fetch('/api/v2/r/warehouses')` 전환 |
| `src/hooks/mydb-dashboard/useDashboardInventorySignals.ts` | 수정 | ✅ 포함 | Firestore `Items` collectionGroup 직접 onSnapshot 제거 및 `v2Fetch('/api/v2/r/stock-balances')`, `v2Fetch('/api/v2/r/items')` 전환 |
| `src/hooks/mydb-dashboard/useDashboardInventoryTable.ts` | 수정 | ✅ 포함 | Firestore `Lists/{id}/Items` getDocs 제거, `/api/v2/exports` POST 트리거 연동(멱등키 포함), 기로드 `allItems` 기반 엑셀 다운로드 |
| `src/app/[lang]/dashboard/components/__tests__/DashboardContent.ui.test.tsx` | 수정 | ✅ 포함 | v2 `signOut` 연동 검증 테스트 보강 |
| `src/hooks/mydb-dashboard/__tests__/dashboardLists.v2.test.ts` | 신규 생성 | ✅ 포함 | 실패하는 시험 후보 및 v2 엔드포인트 호출/멱등키 검증 테스트 (86줄, line-guard 만족) |
| `REPORT_PGR37-DU6.md` | 신규 생성 | ✅ 포함 | 완료 이행 보고서 |

*수정하지 않은 owns 파일:*
- `src/hooks/useMydbDashboard.ts`: 하위 훅 인터페이스 유지로 수정 불필요 확인.
- `src/hooks/mydb-dashboard/dashboardInventory.logic.test.ts`: 기존 9개 로직 테스트 전체 통과 유지 확인.

---

## 3. 선행 실패 시험 검증 (1단계)

`src/hooks/mydb-dashboard/__tests__/dashboardLists.v2.test.ts`를 선행 작성 후 실행하여 실패를 확인하였습니다.

### 실행 명령:
```bash
npx vitest run src/hooks/mydb-dashboard/__tests__/dashboardLists.v2.test.ts
```

### 실패 원문 로그:
```text
 FAIL  src/hooks/mydb-dashboard/__tests__/dashboardLists.v2.test.ts > dashboard v2 resources > should load warehouses from /api/v2/r/warehouses and items from /api/v2/r/stock-balances
AssertionError: expected "vi.fn()" to be called with arguments: [ '/api/v2/r/warehouses', Anything ]

Number of calls: 0

Ignored nodes: comments, script, style
<html>
  <head />
  <body>
    <div />
    <div />
  </body>
</html>
 ❯ timeout src/hooks/mydb-dashboard/__tests__/dashboardLists.v2.test.ts:83:25
     81|
     82|     await waitFor(() => {
     83|       expect(mockFetch).toHaveBeenCalledWith('/api/v2/r/warehouses', expect.anything());
       |                         ^
     84|       expect(mockFetch).toHaveBeenCalledWith('/api/v2/r/stock-balances', expect.anything());
     85|     }, { timeout: 1000 });

 Test Files  1 failed (1)
      Tests  1 failed (1)
```

---

## 4. v2 자원 라우트 전환 구현 내역 (2단계)

1. **DashboardContent.tsx**:
   - `auth.signOut()` 호출부를 `@/lib/v2/auth`의 `signOut()`으로 변경.
   - 미할당 상태(`role === 'personal'` 또는 `!company_code`) 처리 시 Supabase Auth 세션 해제 후 `/login` 이동.

2. **useDashboardLists.ts**:
   - Firestore `Companies/{company_code}/Inventory_Lists` onSnapshot 구독 제거.
   - `v2Fetch<{ rows: WarehouseRow[] }>('/api/v2/r/warehouses')` 호출로 대체.
   - `AbortController` 클린업 적용 및 본사/지점 RBAC 필터링(`getClientBranchScope`, `isCompanyWideScope`, `getViewableBranchSet`) 및 정렬(`sortWarehouseLists`), 데모 모드 창고 주입 로직 보존.
   - `appUser` 전체 객체 대신 `companyCode`, `rank`, `role`, `branch` 등으로 `useEffect` 의존성 값 좁힘.

3. **useDashboardInventorySignals.ts**:
   - Firestore `Items` collectionGroup 직접 쿼리 제거.
   - `v2Fetch('/api/v2/r/stock-balances')` 및 `v2Fetch('/api/v2/r/items')` 병렬 호출로 전환.
   - 수불 잔액(on_hand, reserved)과 품목 마스터(name, sku, safety_stock_qty, base_uom_id)를 인메모리 결합하여 `Item[]` 상태 구축.
   - `computeInventorySignals`를 통해 부족/품절/유통기한 임박 품목 계산 및 데모 모드 호환성 보존.
   - `AbortController` 클린업 및 의존성 값 좁힘 적용.

4. **useDashboardInventoryTable.ts**:
   - 백업 다운로드 클릭 시 Firestore `Companies/{company_code}/Lists/{id}/Items` 직접 getDocs 쿼리 제거.
   - `useRef<string>` 기반 멱등키(`Idempotency-Key`)를 생성·보존하여 `/api/v2/exports` POST 요청(scope: `item`, `stock_balance`)을 호출하도록 연동.
   - 화면에 이미 로드되어 있는 `allItems`를 창고별로 분류하여 ExcelJS 워크시트 생성 및 다운로드 수행.
   - `db` 및 `firebase/firestore` 의존성 완전 제거.

---

## 5. 최종 기계적 검증 결과 (3단계)

### 1) TypeScript 타입 검사:
```text
$ npx tsc --noEmit
Exit code: 0 (에러 0건)
```

### 2) 가드 검사:
- **Modal Portal Guard**:
  ```text
  $ node scripts/harness/modal-portal-guard.mjs
  [Modal Portal] PASS: 1405 files scanned, 0 unportaled modal elements (allowed baseline: 8 in 7 files)
  Exit code: 0
  ```
- **View Inline Guard**:
  ```text
  $ node scripts/harness/view-inline-guard.mjs
  PASS view-inline guard: 0 violations found
  Exit code: 0
  ```
- **Line Guard (200줄 래칫)**:
  ```text
  $ node scripts/harness/line-guard.mjs
  [Line Guard] 200줄 초과 파일 개수: 0 (기준선: 0)
  [Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
  Exit code: 0
  ```

### 3) 단위 및 UI 테스트 검증:
- **v2 신규 제안 테스트**:
  ```text
  $ npx vitest run src/hooks/mydb-dashboard/__tests__/dashboardLists.v2.test.ts
   RUN  v4.1.12 A:/lanes/pgr37-du6
   Test Files  1 passed (1)
        Tests  1 passed (1)
     Duration  1.61s
  Exit code: 0
  ```
- **재고 로직 테스트**:
  ```text
  $ npx vitest run src/hooks/mydb-dashboard/dashboardInventory.logic.test.ts
   RUN  v4.1.12 A:/lanes/pgr37-du6
   Test Files  1 passed (1)
        Tests  9 passed (9)
     Duration  261ms
  Exit code: 0
  ```
- **대시보드 UI 테스트**:
  ```text
  $ npx vitest run -c vitest.ui.config.mts src/app/[lang]/dashboard/components/__tests__/DashboardContent.ui.test.tsx
   RUN  v4.1.12 A:/lanes/pgr37-du6
   Test Files  1 passed (1)
        Tests  3 passed (3)
     Duration  2.89s
  Exit code: 0
  ```

---

## 6. 미처리 항목 및 특이사항
- **미처리 항목**: 없음 (`PLAN.md` 묶음 6 요구사항 전건 100% 이행 완료).
- **owns 외 파일 변경**: 0건 (`git status -s` 확인 완료).
