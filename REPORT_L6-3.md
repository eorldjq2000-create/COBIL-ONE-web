# REPORT: L6-3 — LOT 반출 + 월 리포트

## 1. 수정 파일 목록 (owns 대조)

모든 수정/생성 파일은 PLAN.md 의 `owns` 범위 내에 정확히 포함됨.

- `src/services/inventory/lotReleaseOut.ts` (신규, 178줄)
- `src/services/inventory/lotReleaseOut.test.ts` (신규, 198줄)
- `src/app/api/inventory/lots/[lotId]/release-out/route.ts` (신규, 44줄)
- `src/app/api/inventory/lots/[lotId]/release-out/route.test.ts` (신규, 126줄)
- `src/lib/inventory/lots/summarizeLotMonth.ts` (수정, ≤6줄 수정, 172줄)
- `src/lib/inventory/lots/summarizeLotMonth.autoout.test.ts` (신규, 99줄)
- `src/lib/inventory/lots/lotReportXlsx.ts` (신규, 73줄)
- `src/lib/inventory/lots/lotReportXlsx.test.ts` (신규, 108줄)
- `src/lib/inventory/lots/lotXlsx.ts` (수정, base 유니온에 'lot-report' 추가, 삭제 1줄, 176줄)
- `src/services/inventory/lotReport.ts` (신규, 97줄)
- `src/services/inventory/lotReport.test.ts` (신규, 137줄)
- `src/app/api/inventory/lots/report/route.ts` (신규, 47줄)
- `src/app/api/inventory/lots/report/route.test.ts` (신규, 132줄)
- `REPORT_L6-3.md` (신규)

## 2. 세부 구현 결과

1. **LOT 반출 서비스 (`lotReleaseOut.ts`)**:
   - `RELEASE_PURPOSES_MAP`: `DISPOSAL` (폐기, `LOT폐기`), `SUPPLIER_RETURN` (`LOT_RETURN`, `LOT반품`), `TEST` (`TEST`, `LOT시험`) 3종 매핑.
   - `readReleaseOutInTx`: V2 검증, 창고/품목 ID 검증, `loadItem`, `readLotOutCtx` 수행. 닫힌 LOT는 덧붙이지 않음.
   - `executeReleaseOutInTx`: `qty` 정수≥1 검사, LOT 잔량 검사 (`LOT_SHORT`), 품목 수량 검사 (`INSUFFICIENT_STOCK`), 사유 길이(1~200) 검사. 트랜잭션 내 `applyStockChangeInTx` 배선 및 `Inventory_Transactions` (OUT, sub_type) 작성.
   - 식품 품목은 `approval` 없이 호출 시 가드가 409 `LOT_FOOD_APPROVAL_REQUIRED` 반환 (쓰기 0). 승인 실행부(`approval` 동봉) 호출 시 정상 처리.
   - `releaseOut`: 멱등 키 캐시(`readMoveKey`/`writeMoveKey`), `runLotWork` 트랜잭션, `auditLot` 기록.

2. **반출 라우트 (`POST /api/inventory/lots/[lotId]/release-out/route.ts`)**:
   - `authorizeLotWork(req, 'W')` 검증.
   - Zod `.strict()` 스키마로 모르는 필드(`lotPurpose`, `approval` 등) 400 거부.
   - `lotId` 64자 정규식 검증.

3. **월 리포트 집계 수정 (`summarizeLotMonth.ts`)**:
   - `AUTO_OUT` 미확인 집계 시 `consumes` 배열의 각 `open_qty` 합산 반영.

4. **월 리포트 서비스 (`lotReport.ts`)**:
   - `scope !== 'ALL'` 사용자 403 `REPORT_COMPANY_WIDE_ONLY` 차단.
   - 월 포맷 (`YYYY-MM`, 2020-01 ~ 현재월) 검증.
   - `LotMonthStats` (당월/전월) 조회 및 `LotMovements` (2000건 제한, 초과 시 `truncated_types`) 조회. 통계 문서 부재 시 `OUT`/`OUT_DIRECT` 이동 기록 보충.

5. **월 리포트 엑셀 및 라우트 (`lotReportXlsx.ts`, `route.ts`)**:
   - 요약/품목별/담당자별 3개 시트 생성. 수식 주입 방지(`=`, `+`, `@`).
   - 엑셀 요청 시 `lotExportLimit` (10분 5회) 레이트 리밋 적용.

## 3. verify 실제 출력과 exit code

- Exit code: `0`
- 실제 출력 (마지막 10줄):

```text
 RUN  v4.1.12 A:/안티그래비티/코빌원/MY-DB-l6-3


 Test Files  112 passed (112)
      Tests  672 passed (672)
   Start at  10:31:33
   Duration  10.38s (transform 7.51s, setup 0ms, import 85.17s, tests 7.77s, environment 19ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
ALL VERIFY GATES PASSED (EXIT 0)
```

## 4. 처리하지 못한 항목

- 없음 (계획된 모든 항목 100% 완료).

## 5. 범위 밖이라 안 고친 발견 사항

- LATEST.md 하네스 로그에 기록된 타 프로젝트 규칙 린트 복사본 동일성 드리프트(`COBIL-admin-idx-t`, `MY-DB-vt-2`) 및 자격증명 스캔 경고는 본 L6-3 작업의 owns 파일 범위 밖이므로 수정하지 않음.
