# REPORT — L0b-1 LOT 감소 경로 연결 ①(조정·직접 입출고·바코드 빼기·품목 수정)

## 1. 수정한 파일 목록 (owns 대조)
- `src/lib/inventory/lots/wireLotOut.ts` (신규, 96줄)
- `src/lib/inventory/lots/wireLotOut.test.ts` (신규, 80줄)
- `src/app/api/inventory/stock-adjust/route.ts` (수정, 183줄, +14줄)
- `src/app/api/inventory/stock-adjust/route.lotout.test.ts` (신규, 142줄)
- `src/app/api/inventory/transactions/route.ts` (수정, 188줄, -10줄)
- `src/app/api/inventory/transactions/parseBody.ts` (신규, 69줄)
- `src/app/api/inventory/transactions/route.lotout.test.ts` (신규, 164줄)
- `src/app/api/warehouse/barcode/route.ts` (수정, 171줄, -26줄)
- `src/app/api/warehouse/barcode/route.lotout.test.ts` (신규, 138줄)
- `src/services/inventory/itemUpdate.ts` (수정, 195줄, -2줄)
- `src/services/inventory/itemUpdate.lotout.test.ts` (신규, 180줄)
- `REPORT_L0b-1.md` (본 리포트)
*모든 신규/수정 파일 200줄 이하 엄수 (Line Guard 28/28 통과)*

## 2. 경로별 늘어난 줄 수
- `wireLotOut.ts`: 96줄 (새 공용 연결 함수: `readLotOutCtx`, `lotPlanFromBody`, `lotHashPart`)
- `stock-adjust/route.ts`: 169줄 → 183줄 (+14줄)
- `transactions/route.ts`: 198줄 → 188줄 (-10줄, 본문 파싱 분리 `parseBody.ts` 69줄)
- `warehouse/barcode/route.ts`: 197줄 → 171줄 (-26줄, 포맷 정리 및 4줄 연결)
- `itemUpdate.ts`: 197줄 → 195줄 (-2줄, 포맷 정리 및 4줄 연결)

## 3. verify 실행 결과 (exit 0)
```
[Error Leak Guard] 에러 원문 노출 매치 건수: 94 (기준선: 94)
[Error Leak Guard] PASS: 에러 원문 노출 래칫 기준선 검사를 통과했습니다.
[kst-guard] 실측치: A(toLocale)=86, B(+9h)=2, C(JSX toISO)=1
[kst-guard] 기준선: A=86, B=2, C=1
[kst-guard] PASS: KST 래칫 기준선 검사를 통과했습니다.

 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-l0b-1


 Test Files  94 passed (94)
      Tests  542 passed (542)
   Start at  00:41:05
   Duration  9.20s (transform 6.28s, setup 0ms, import 67.06s, tests 5.75s, environment 21ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```

## 4. 처리하지 못한 항목
- 없음 (계획된 모든 항목 100% 완료)

## 5. 작업 중 발견했으나 고치지 않은 것 (범위 밖)
- 없음
