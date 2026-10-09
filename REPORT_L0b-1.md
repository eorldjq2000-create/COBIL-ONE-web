# REPORT — L0b-1 LOT 감소 경로 연결 ①(조정·직접 입출고·바코드 빼기·품목 수정) [attempt 2]

## 1. 수정한 파일 목록 (owns 대조)
- `src/lib/inventory/lots/wireLotOut.ts` (109줄)
- `src/lib/inventory/lots/wireLotOut.test.ts` (103줄)
- `src/app/api/inventory/stock-adjust/route.ts` (184줄)
- `src/app/api/inventory/stock-adjust/route.lotout.test.ts` (155줄)
- `src/app/api/inventory/transactions/route.ts` (192줄)
- `src/app/api/inventory/transactions/parseBody.ts` (115줄)
- `src/app/api/inventory/transactions/route.lotout.test.ts` (188줄)
- `src/app/api/warehouse/barcode/route.ts` (172줄)
- `src/app/api/warehouse/barcode/route.lotout.test.ts` (151줄)
- `src/services/inventory/itemUpdate.ts` (195줄)
- `src/services/inventory/itemUpdate.lotout.test.ts` (174줄)
- `REPORT_L0b-1.md` (본 리포트)
*모든 신규/수정 파일 200줄 이하 엄수 (Line Guard 28/28 통과)*

## 2. 경로별 줄 수
- `wireLotOut.ts`: 109줄 (`readLotOutCtx`, `lotPlanFromBody`, `lotHashPart`, `assertLotsAllowed`)
- `stock-adjust/route.ts`: 184줄
- `transactions/route.ts`: 192줄 (head 검증 → canManageWarehouse 403 권한 검사 → tail 검증 순서 원복)
- `transactions/parseBody.ts`: 115줄 (`parseTransactionHead`, `parseTransactionTail`, `parseTransactionBody`)
- `warehouse/barcode/route.ts`: 172줄
- `itemUpdate.ts`: 195줄 (`updateData.lots` 400 FIELD_NOT_EDITABLE 유지, `assertLotsAllowed` 400 LOT_NOT_TRACKED 연결)

## 3. attempt 2 해결 내역
- transactions: `parseBody`를 `parseTransactionHead`(사유·필수·회사)와 `parseTransactionTail`(수량·lotPlan·lotHash)로 분리하고 그 사이에 기존 `checkWritePermission` 호출 배치. 권한 없는 사용자 + 잘못된 qty(0, "", 1.5, null) 요청 시 수량 400이 아닌 권한 403 반환 및 권한 읽기 1회 검증 완료.
- 비LOT 품목(isLotItem 거짓)에 본문 lots 가 전달된 경우 4개 경로(조정·직접 입출고·바코드·품목 수정) 모두 400 `LOT_NOT_TRACKED` 반환 (쓰기 0회, 감소/증가 모두).
- itemUpdate: `updateData.lots`는 예전처럼 400 `FIELD_NOT_EDITABLE` 유지, `params.lots` 전달 시 비LOT 품목에 대해 400 `LOT_NOT_TRACKED` 검증 완료.

## 4. verify 실행 결과 (exit 0, 끝 10줄)
```
[Error Leak Guard] PASS: 에러 원문 노출 래칫 기준선 검사를 통과했습니다.
[kst-guard] 실측치: A(toLocale)=86, B(+9h)=2, C(JSX toISO)=1
[kst-guard] 기준선: A=86, B=2, C=1
[kst-guard] PASS: KST 래칫 기준선 검사를 통과했습니다.

 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-l0b-1


 Test Files  94 passed (94)
      Tests  551 passed (551)
   Start at  01:04:53
   Duration  8.24s (transform 6.48s, setup 0ms, import 64.84s, tests 6.20s, environment 17ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```

## 5. 처리하지 못한 항목
- 없음 (계획된 모든 항목 100% 완료)

## 6. 작업 중 발견했으나 고치지 않은 것 (범위 밖)
- 없음
