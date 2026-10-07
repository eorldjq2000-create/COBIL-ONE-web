# REPORT_FIXSX2

## 변경 요약
- **창고 목록 조회 출처 변경**: `export/[entity]/route.ts`의 `items` 분기에서 부모 문서가 없어 운영 환경에서 0건을 반환하던 `Companies/{cc}/Lists` 컬렉션 대신, 실제 창고 문서가 생성·저장되는 `Companies/{cc}/Inventory_Lists` 컬렉션(`.limit(500)`)을 조회하도록 수정.
- **삭제 창고 메모리 필터링**: 인덱스 추가 영향을 주지 않기 위해 쿼리 조건 변경 없이 메모리에서 `listData.is_deleted === true`인 문서를 건너뜀 (`continue`).
- **목록 열 값 통일**: 창고 문서의 `list_name`을 우선 사용하고, 없으면 문서 `id`를 폴백으로 사용 (`listData.list_name || listDoc.id`).
- **테스트 격리 및 신규 검증 작성**:
  - `src/app/api/export/[entity]/route.items.test.ts`: mock의 창고 출처를 `Inventory_Lists`로 변경(기존 expect 검증문 100% 보존, 192줄로 200줄 래칫 준수).
  - `src/app/api/export/[entity]/route.items.inventoryLists.test.ts`: 운영과 동일하게 `Lists` 나열이 빈 결과를 반환하는 상태에서 `Inventory_Lists` 활성 1개 + 삭제 1개 시 삭제 창고 Items 조회 0회 및 활성 창고 3개 품목 정상 내보내기, 창고 0개 시 헤더만 반환되는 엣지 케이스 검증(126줄).

## 테스트 이름
- `GET /api/export/items FIX-SX (route.items)`
  - Lists 2개·각 Items 3개 → 6행 + 목록 열
  - 품목 0개 → 헤더만
  - 5,001건 → 5,000 + 헤더
  - 목록 3개, 첫 목록 Items 5001개 → 응답 5001행 + Truncated 1, 2·3번째 목록 Items 조회 0회
  - 사용자 4번째 요청 429·Firestore 읽기 0
  - 회사 5번째 요청(다른 사용자) 429
- `GET /api/export/items FIX-SX2 (route.items.inventoryLists)`
  - 운영 조건: Lists 나열 빈 결과, Inventory_Lists 활성 1개 + 삭제 1개, 품목 3개 -> 응답 3행+헤더, 삭제 창고 조회 0회
  - Inventory_Lists 0개 -> 헤더만
- `src/app/api/export/route.test.ts`
- `src/lib/subscription/apiModuleGate.export.test.ts`
- `src/lib/billing/usageQuery.test.ts`
- `src/lib/billing/usageStamp.test.ts`
- `src/lib/billing/userModuleGate.stamp.test.ts`

## verify 실행 결과 (끝 10줄)
```
Test Files  7 passed (7)
     Tests  25 passed (25)
  Start at  19:37:33
  Duration  1.26s (transform 291ms, setup 0ms, import 3.48s, tests 82ms, environment 1ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```
- Exit code: 0
