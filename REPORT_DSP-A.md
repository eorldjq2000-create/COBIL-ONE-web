# REPORT_DSP-A

## 1. 개요 및 구현 결과
- **작업 목적**: DSP-A — 배차·운임(결정 42A·44A, PRD 승인) 첫 기능 조각 구현
- **배송 완료 공용 함수**: `src/lib/logistics/deliverShipment.ts` `deliverShipmentInTx` 추출, 기존 `deliver/route.ts` 적용 (기존 시험 무수정 통과)
- **창고 쓰기 권한 공용 함수**: `src/lib/dispatch/requireWarehouseWrite.ts` `requireWarehouseWrite` 추출 및 라우트 적용
- **차량/기사 관리 API**: `src/services/logistics/fleet.ts` 및 4개 라우트(`vehicles`, `vehicles/[id]`, `drivers`, `drivers/[id]`) 구현
  - 차량 번호 정규화 및 `VehiclePlates/{normPlate}` 예약 문서 단일 트랜잭션 보장
  - PATCH 번호 변경 시 새 예약 생성 + 본체 변경 + 옛 예약 삭제 원자적 트랜잭션 처리
  - 배차 중인 차량(`DispatchSheets` 오늘 이후 RELEASED) 비활성화 방어 (409 `VEHICLE_IN_USE`)
  - 기사 휴대폰 번호 정규화(`01` 시작 10~11자리) 및 목록 조회 시 가운데 마스킹(`010-****-1234`), 단건 조회 시 원문 반환
  - 지점 격리(`readBranchSwitch`, `branchScope`, `canSeeDoc`) 및 타사 격리(404)
- **품목 단위 무게**: `src/lib/inventory/unitWeight.ts` `parseUnitWeight` 구현 및 `src/services/inventory/itemUpdate.ts`의 `EDITABLE_ITEM_FIELDS`에 `unit_weight_kg` 반영 (줄 수 198줄 준수)
- **규율 준수**: 전 파일 200줄 이하(line-guard 통과), error-leak-guard(caught 변수명 적용으로 기준선 94건 유지), BOM 없음, push 및 하위 에이전트 미사용

## 2. 수정한 파일 목록 (owns 대조)
- `src/lib/logistics/deliverShipment.ts` (신규)
- `src/lib/logistics/deliverShipment.test.ts` (신규)
- `src/app/api/logistics/shipments/[id]/deliver/route.ts` (수정)
- `src/lib/dispatch/requireWarehouseWrite.ts` (신규)
- `src/lib/dispatch/requireWarehouseWrite.test.ts` (신규)
- `src/app/api/logistics/vehicles/route.ts` (신규)
- `src/app/api/logistics/vehicles/[id]/route.ts` (신규)
- `src/app/api/logistics/drivers/route.ts` (신규)
- `src/app/api/logistics/drivers/[id]/route.ts` (신규)
- `src/services/logistics/fleet.ts` (신규)
- `src/services/logistics/fleet.test.ts` (신규)
- `src/services/inventory/itemUpdate.ts` (수정, 198줄)
- `src/lib/inventory/unitWeight.ts` (신규)
- `src/lib/inventory/unitWeight.test.ts` (신규)
- `REPORT_DSP-A.md` (신규)

## 3. verify 실행 결과 (exit code 0)
```
[Error Leak Guard] 에러 원문 노출 매치 건수: 94 (기준선: 94)
[Error Leak Guard] PASS: 에러 원문 노출 래칫 기준선 검사를 통과했습니다.
PASS view-inline guard: 0 violations found

 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-dsp-a


 Test Files  84 passed (84)
      Tests  615 passed (615)
   Start at  01:40:18
   Duration  7.31s (transform 7.17s, setup 0ms, import 54.61s, tests 3.32s, environment 15ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```
