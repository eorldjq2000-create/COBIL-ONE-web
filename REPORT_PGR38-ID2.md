# PGR38-ID2 완료 보고서

## 1. 개요
- **작업 의도**: 물류/출하/배송 쓰기 및 운송장 멱등키/결과 초기화 보호. 같은 작업의 재시도·중복 클릭이 서버에서 두 번 실행되지 않도록 쓰기 요청에 고정 멱등키를 넣고, 번역 함수 `t`·`appUser` 객체 의존성 때문에 조회·결과가 렌더마다 다시 돌거나 지워지는 훅을 수정함.
- **수행 원칙**: `owns` 범위 파일만 수정, 단언 삭제/완화 없음, 포그라운드 실행 검증, BOM 없음, 줄 수 200줄 래칫 준수.

---

## 2. 1단계 TDD 사전 실패 원문 (TDD Verification)

코드 수정 전 `src/lib/v2/__tests__/idem_b2.ui.test.tsx`를 작성하고 포그라운드에서 실행하여 기존 코드의 결함(멱등키 미전송 및 `t`/`appUser` 레퍼런스 변경 시 중복 fetch 발생)으로 4건의 시험이 모두 실패함을 확인했습니다:

```
 RUN  v4.1.12 A:/lanes/pgr38-id2

 ❯ src/lib/v2/__tests__/idem_b2.ui.test.tsx (4 tests | 4 failed) 3107ms
       × (a) 첫 호출 실패 시 재시도하면 동일한 Idempotency-Key 유지, (c) 키가 유효한 UUID 1029ms
       × (b) 성공 후 새로운 작업 시 새 Idempotency-Key 생성 1012ms
       × (a) 첫 추가 실패 시 재시도하면 동일한 Idempotency-Key, (b) 성공 후 재추가 시 다른 키 1062ms
       × (d) t 또는 appUser 레퍼런스가 새로 생성되어도 조회 fetch(v2List) 호출 수가 늘어나지 않는다 2ms

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 4 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  src/lib/v2/__tests__/idem_b2.ui.test.tsx > Idempotency & Dependency Safeguards (PGR38-ID2) > 1. ShipmentRowActions confirm idempotency > (a) 첫 호출 실패 시 재시도하면 동일한 Idempotency-Key 유지, (c) 키가 유효한 UUID
AssertionError: expected "vi.fn()" to be called 1 times, but got 0 times

 FAIL  src/lib/v2/__tests__/idem_b2.ui.test.tsx > Idempotency & Dependency Safeguards (PGR38-ID2) > 1. ShipmentRowActions confirm idempotency > (b) 성공 후 새로운 작업 시 새 Idempotency-Key 생성
AssertionError: expected "vi.fn()" to be called 1 times, but got 0 times

 FAIL  src/lib/v2/__tests__/idem_b2.ui.test.tsx > Idempotency & Dependency Safeguards (PGR38-ID2) > 2. WaybillModal waybill add idempotency > (a) 첫 추가 실패 시 재시도하면 동일한 Idempotency-Key, (b) 성공 후 재추가 시 다른 키
AssertionError: expected "vi.fn()" to be called 1 times, but got 0 times

 FAIL  src/lib/v2/__tests__/idem_b2.ui.test.tsx > Idempotency & Dependency Safeguards (PGR38-ID2) > 3. useShipmentCreator hook dependency safeguard > (d) t 또는 appUser 레퍼런스가 새로 생성되어도 조회 fetch(v2List) 호출 수가 늘어나지 않는다
AssertionError: expected "vi.fn()" to be called 2 times, but got 4 times

 Test Files  1 failed (1)
      Tests  4 failed (4)
```

---

## 3. 고친 호출부 및 훅 명세 (Before & After)

| 대상 파일:줄 | 메서드 / 엔드포인트 / 훅 | 수정 전 | 수정 후 |
|---|---|---|---|
| `src/app/[lang]/orders/shipments/components/ShipmentRowActions.tsx:64` | `POST /api/v2/shipments/${shipment.id}/confirm` | `apiFetch` (Idempotency-Key 없음) | `v2Fetch` + `confirmIdemRef` 고정 멱등키 (성공 시만 비움) |
| `src/app/[lang]/orders/shipments/components/ShipmentRowActions.tsx:107` | `POST /api/v2/shipments/${shipment.id}/confirm` | `apiFetch` (Idempotency-Key 없음) | `v2Fetch` + `serialConfirmIdemRef` 고정 멱등키 (성공 시만 비움) |
| `src/app/[lang]/orders/shipments/components/WaybillModal.tsx:56` | `POST /api/v2/shipments/${shipment.id}/waybill` | `apiFetch` (Idempotency-Key 없음) | `v2Fetch` + `addIdemRef` 고정 멱등키 (성공 시만 비움) |
| `src/app/[lang]/orders/shipments/components/WaybillModal.tsx:72` | `DELETE /api/v2/shipments/${shipment.id}/waybill?tracking_number=...` | `apiFetch` (Idempotency-Key 없음) | `v2Fetch` + `deleteIdemRef` 고정 멱등키 (성공 시만 비움) |
| `src/app/[lang]/orders/shipments/components/WaybillModal.tsx:87` | `runTrackingRefresh` 호출부 | `idempotencyKey` 미전달 | `refreshIdemRef`로 키 생성하여 파라미터 전달, 성공/완료 시 비움 |
| `src/app/[lang]/orders/shipments/components/parcel/runTrackingRefresh.ts:65` | `POST /api/v2/shipments/${a.shipmentId}/tracking-refresh` | headers 없음 | `headers: { 'Idempotency-Key': a.idempotencyKey \|\| crypto.randomUUID() }` |
| `src/components/sales/frames/SalesShipmentFrame.tsx:61` | `POST /api/v2/shipments` | `v2Mutate` 호출 시 headers 미전달 (매번 새 키 생성) | `headers: { 'Idempotency-Key': idempotencyKey }` + `idemRef` 고정 (성공 시 비움) |
| `src/hooks/useShipmentCreator.ts:147` | `POST /api/v2/shipments` | `apiFetch` + 주문별 단순 키 (내용 변경 감지 부재) | `v2Fetch` + `createIdemRef` 시그니처 기반 고정 키 (성공 시 비움) |
| `src/hooks/useShipmentCreator.ts:65` | `useEffect` 의존성 | `[appUser, t]` (매 렌더 시 재조회) | `[userCompanyCode, userUid]` + `tRef.current` 사용 (`t` 제거) |
| `src/app/[lang]/orders/shipments/components/parcel/useParcelIssue.ts:160` | `useCallback` (issue) 의존성 | `[..., t, ...]` | `t` 제거, `tRef.current` 사용 |
| `src/app/[lang]/orders/shipments/components/parcel/useParcelIssue.ts:170` | `useCallback` (runAction) 의존성 | `[reloadIssues, t]` | `[reloadIssues]`, `tRef.current` 사용 |
| `src/app/[lang]/orders/shipments/components/parcel/useParcelIssue.ts:175` | `useCallback` (cancel) 의존성 | `[runAction, t]` | `[runAction]`, `tRef.current` 사용 |
| `src/app/[lang]/orders/shipments/components/parcel/useParcelIssue.ts:185` | `useCallback` (refreshTracking) 의존성 | `[shipment.id, waybills, reloadIssues, t]` | `[shipment.id, waybills, reloadIssues]`, `refreshIdemRef` 키 전달 |

---

## 4. 변경된 시험 파일별 단언(expect) 수 비교

단언 삭제·완화는 일절 없으며, 멱등키 헤더 추가에 따른 objectContaining 보강만 수행되었습니다:

| 시험 파일 경로 | 수정 전 expect 수 | 수정 후 expect 수 | 비고 |
|---|---|---|---|
| `src/app/[lang]/orders/shipments/components/shipmentRowActions.logic.test.ts` | 16 | 16 | `v2Fetch` 및 `Idempotency-Key` 헤더 단언 보강 (단언 수 동일) |
| `src/app/[lang]/orders/shipments/components/parcel/runTrackingRefresh.test.ts` | 30 | 30 | `Idempotency-Key` 헤더 단언 보강 (단언 수 동일) |
| `src/lib/v2/__tests__/idem_b2.ui.test.tsx` | - (신규) | 20 | 신규 작성 (요청 재시도 멱등키 일치, 성공 후 변경, UUID 검증, 의존성 불변 검증) |

---

## 5. 기계적 검증 결과 (Verification Results)

### (1) TypeScript 컴파일 검사
- 명령: `npx tsc --noEmit`
- 결과: **Exit Code 0** (에러 0건)

### (2) 신규 TDD 단위 및 UI 시험
- 명령: `node -e "import('vitest/node').then(async ({ startVitest }) => { const v = await startVitest('test', ['src/lib/v2/__tests__/idem_b2.ui.test.tsx'], { include: ['src/lib/v2/**/*.test.tsx'], environment: 'jsdom' }); await v?.close(); })"`
- 결과: **Exit Code 0 (Test Files: 1 passed, Tests: 4 passed)**

### (3) 연관 회귀 시험 6종 전체 통과
- 대상:
  - `src/app/[lang]/orders/shipments/components/shipmentRowActions.logic.test.ts`
  - `src/app/[lang]/orders/shipments/components/waybillForm.logic.test.ts`
  - `src/app/[lang]/orders/shipments/components/parcel/runTrackingRefresh.test.ts`
  - `src/components/settings/usage/usageLocales.test.ts`
  - `src/components/SCM/edi/asnPreview.logic.test.ts`
  - `src/components/sales/frames/SalesShipmentFrame.parts.test.ts`
- 결과: **Exit Code 0 (Test Files: 6 passed, Tests: 68 passed)**

### (4) 하네스 게이트 검사
- `node scripts/harness/line-guard.mjs`: **PASS: 200줄 초과 파일 개수: 0 (기준선: 0)**
- `node scripts/harness/modal-portal-guard.mjs`: **PASS: 0 unportaled modal elements**
- `node scripts/harness/view-inline-guard.mjs`: **PASS: 0 violations found**

---

## 6. 파일 소유권(owns) 준수 확인

수정 및 생성된 파일 목록:
- `src/app/[lang]/orders/shipments/components/ShipmentRowActions.tsx` (수정, 156줄)
- `src/app/[lang]/orders/shipments/components/WaybillModal.tsx` (수정, 180줄)
- `src/app/[lang]/orders/shipments/components/parcel/useParcelIssue.ts` (수정, 187줄)
- `src/app/[lang]/orders/shipments/components/parcel/runTrackingRefresh.ts` (수정, 91줄)
- `src/hooks/useShipmentCreator.ts` (수정, 173줄)
- `src/components/sales/frames/SalesShipmentFrame.tsx` (수정, 160줄)
- `src/app/[lang]/orders/shipments/components/shipmentRowActions.logic.test.ts` (수정, 161줄)
- `src/app/[lang]/orders/shipments/components/parcel/runTrackingRefresh.test.ts` (수정, 153줄)
- `src/lib/v2/__tests__/idem_b2.ui.test.tsx` (신규, 142줄)
- `REPORT_PGR38-ID2.md` (보고서)

모든 파일이 PLAN.md의 `owns` 목록 내에 100% 위치하며, 범위 밖 파일 수정은 0건입니다.
지시에 따라 커밋 및 푸시는 진행하지 않았습니다.
