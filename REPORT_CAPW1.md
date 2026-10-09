# CAPW1 작업 완료 보고서

## 1. 개요 및 목적
- **목적**: 창고 용량 초과 시 화면에 경고(toast.warning) 미노출 결함 해결 및 지점 이동(도착 창고)·재고 조정 입고(IN) 경로에 용량 가드(`checkInboundCapacity` / `capacityResponse`) 적용.
- **원칙**: 트랜잭션 전 검사, 200줄 래칫 준수, sonner 토스트 일원화, 기존 테스트 보존 및 신규 단위/통합 테스트 추가.

## 2. 수정한 파일 목록 (owns 대조)
- [x] `src/lib/inventory/capacityWarningText.ts` (신규: 템플릿 치환 순수 함수)
- [x] `src/lib/inventory/capacityWarningText.test.ts` (신규: 단위 테스트 5건)
- [x] `src/app/[lang]/orders/inbound/inspect/components/InboundInspectContent.tsx` (수정: 192줄, capacity_warning 토스트 및 409 에러 메시지 처리)
- [x] `src/hooks/item/useItemTableSubmitActions.ts` (수정: 138줄, dispatchApi 응답 내 capacity_warning 토스트 반영)
- [x] `src/app/api/warehouse/branch-transfer/route.ts` (수정: 181줄, 트랜잭션 전 가드 호출 및 성공 응답 병합)
- [x] `src/app/api/warehouse/branch-transfer/route.capacity.test.ts` (신규: 3개 케이스 테스트)
- [x] `src/app/api/inventory/stock-adjust/route.ts` (수정: 169줄, IN 타입 트랜잭션 전 가드 호출 및 성공 응답 병합)
- [x] `src/app/api/inventory/stock-adjust/route.capacity.test.ts` (신규: 4개 케이스 테스트)
- [x] `REPORT_CAPW1.md` (신규: 결과 보고서)

## 3. 세부 항목별 결과 및 판단 근거
1. **capacityWarningText.ts**:
   - `formatCapacityWarning(template, w)` 구현 (`{used}`, `{incoming}`, `{capacity}` 치환).
   - 기본 템플릿 및 alias 지원, 단위 테스트 5건 통과.
2. **InboundInspectContent.tsx**:
   - 성공 시 `data.capacity_warning`이 존재하면 `toast.warning(formatCapacityWarning(...))` 노출.
   - 실패 시 `data.code === 'CAPACITY_EXCEEDED'`이면 동일 문구로 `toast.error(...)` 노출.
3. **useItemTableSubmitActions.ts**:
   - **근거**: `dispatchApi`(`useOfflineDispatcher`)는 비동기 호출 성공 시 서버 JSON 응답 본문(`return data;`)을 반환하므로, `const res = await dispatchApi(...)` 후 `res?.capacity_warning`이 존재할 때 `toast.warning`을 호출하도록 반영함.
4. **branch-transfer route**:
   - **근거**: 트랜잭션 전 `checkInboundCapacity(adminDb, company_code, toListId, [{ itemId: sku_code, qty: validAmount }])` 호출. `capacityGuard` 내부에서 도착 창고 품목의 `data.sku_code`를 `itemMap`에 `itemMap.set(data.sku_code, it)`로 인덱싱하므로, `sku_code`를 `itemId`로 넘겨 도착 창고의 기존 품목 및 `units_per_pallet`를 정확히 조회함. 가드 선택 인자 추가 없이 안전하게 도착 창고 용량 검증 수행.
   - BLOCK 초과 시 409 반환(트랜잭션 미실행), WARN 초과 시 200 + `capacity_warning` 반환, 용량 미설정 시 기존 응답 유지.
5. **stock-adjust route**:
   - `type === 'IN'`일 때만 트랜잭션 전 `checkInboundCapacity` 호출. `type === 'OUT'`일 때는 가드 호출 0회.
   - BLOCK 초과 409, WARN 초과 200 + `capacity_warning`, 용량 미설정 기존 응답.

## 4. verify 실행 결과 (Exit Code: 0)

```
PASS view-inline guard: 0 violations found
[Modal Portal] PASS: 926 files scanned, 0 unportaled modal elements (allowed baseline: 8 in 7 files)
[Error Leak Guard] 에러 원문 노출 매치 건수: 94 (기준선: 94)
[Error Leak Guard] PASS: 에러 원문 노출 래칫 기준선 검사를 통과했습니다.

 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-capw1

 Test Files  70 passed (70)
      Tests  384 passed (384)
   Start at  13:51:24
   Duration  6.09s (transform 4.46s, setup 0ms, import 51.39s, tests 4.18s, environment 12ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```
