# REPORT_L5a: LOT 조회 API 1차(목록·번호 검색·추적·거래처 가림)

## 1. 항목별 결과
- **src/lib/inventory/lots/maskClient.ts**: 거래처 라벨 마스킹(8자 이상 끝 4자리, 8자 미만/null 전체 가림) 및 canViewSales 여부에 따른 객체 복사/키 제거 구현 완료.
- **src/lib/inventory/lots/lotReadTestDb.ts**: 쓰기 메서드 없는 읽기 전용 테스트 DB 인메모리 구현(82줄, 90줄 이하 준수).
- **src/lib/inventory/lots/lotReadAuth.ts**: 인증 검사(401) → company_code 검사(400) → canViewWarehouse 권한 검사(403, DB 읽기 0) → canViewSales 권한 조회 → 지점 격리 scope 계산 → nowMs 단일 타임스탬프 반환.
- **src/lib/inventory/lots/lotListView.ts**: LOT 필터 6종, toMs 변환, KST 기준 소비기한 계산(daysLeft, 당일 0/어제 -1/내일 1), lotStatusOf 상태 판정 우선순위(EXPIRED > INSPECTION > HELD > OK), buildItemRow 행 조립 및 matchesFilter 구현.
- **src/lib/inventory/lots/lotRead.ts**: 창고 메타(readWarehouse), 품목 목록 커서 페이징(readTrackedItemsPage, 50개 기준), V2 열린 LOT(readOpenV2Lots), 옛 LOT(readLegacyOpenLots, 1000개 한도), 번호별 LOT 검색(readLotsByNumber, 50개 한도), LOT 단건(readLot), LOT 이동 이력(readLotMovements, 500개 한도), 품목 AUTO_OUT(readItemAutoOuts, 500개 한도), 창고 미해결 AUTO_OUT(readUnresolvedAutoOutsByWarehouse, 1000개 한도), 미지정 출하 후보(readPossibleUnassigned, 500개 한도), 보류 이력(readHolds, 100개 한도), 월 통계(readMonthStats).
- **src/lib/inventory/lots/lotTimeline.ts**: 타입별 direction 매핑(+1/-1/0), movement/AUTO_OUT/OUT_UNASSIGNED 타임라인 행 변환(toTimelineRow, 허용 필드 외 제거), buildTrace 이력 조립 및 거래처별 출하 합산 정렬, 마지막 단계 maskClientForViewer 전수 적용.
- **src/app/api/inventory/lots/route.ts**: GET /api/inventory/lots 구현(warehouseId 필수, filter 6종, itemId 단건, cursor 페이징, AUTO_OUT 배치 집계, 월 통계 비율 계산, 에러 원문 비노출 apiError).
- **src/app/api/inventory/lots/search/route.ts**: GET /api/inventory/lots/search 구현(lot_number 1~64자 검증, 지점 격리 필터링, 대소문자 정확 일치 검색).
- **src/app/api/inventory/lots/[lotId]/route.ts**: GET /api/inventory/lots/[lotId] 구현(lotId 정규식 검증, V2 LOT 이동/AUTO_OUT/미지정출하후보/보류 병렬 조회, 옛 LOT 이동 쿼리 배제, 영업 권한별 거래처 가림 trace 반환).
- **단위/통합 테스트**:
  - `src/lib/inventory/lots/maskClient.test.ts` (6 passed)
  - `src/lib/inventory/lots/lotReadTestDb.ts` 연동 테스트 통과
  - `src/lib/inventory/lots/lotReadAuth.test.ts` (6 passed)
  - `src/lib/inventory/lots/lotListView.test.ts` (6 passed)
  - `src/lib/inventory/lots/lotRead.test.ts` (7 passed)
  - `src/lib/inventory/lots/lotTimeline.test.ts` (8 passed)
  - `src/app/api/inventory/lots/route.test.ts` (7 passed)
  - `src/app/api/inventory/lots/search/route.test.ts` (7 passed)
  - `src/app/api/inventory/lots/[lotId]/route.test.ts` (6 passed)
  - `src/app/api/inventory/lots/route.mask.test.ts` (2 passed)

## 2. 건너뛴 것
- 없음 (PLAN.md 에 명시된 11개 작업 및 조건 모두 이행).
- 계약 외 항목(L5b 몫인 by-client, suggest, ?format=xlsx 및 L8 몫인 화면 UI/i18n)은 계획대로 제외.

## 3. verify 끝 10줄
```text
[Error Leak Guard] 에러 원문 노출 매치 건수: 94 (기준선: 94)
[Error Leak Guard] PASS: 에러 원문 노출 래칫 기준선 검사를 통과했습니다.
[kst-guard] 실측치: A(toLocale)=86, B(+9h)=2, C(JSX toISO)=1
[kst-guard] 기준선: A=86, B=2, C=1
[kst-guard] PASS: KST 래칫 기준선 검사를 통과했습니다.

 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-l5a

 Test Files  31 passed (31)
      Tests  192 passed (192)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```
