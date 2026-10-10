# REPORT_DSP-B-F1: 배차표 저장 정차 필드 허용 목록 적용 및 보안 결함 정정

## 1. 수정 파일 목록 (owns 대조)
- [x] `src/lib/dispatch/dispatchPlan.logic.ts` (190줄 <= 200줄)
- [x] `src/lib/dispatch/dispatchPlan.allowlist.test.ts` (124줄 <= 200줄)
- [x] `src/services/logistics/dispatchSheets.ts` (177줄 <= 200줄)
- [x] `src/services/logistics/dispatchSheets.allowlist.test.ts` (188줄 <= 200줄)
- [x] `REPORT_DSP-B-F1.md`

## 2. 출하 표시 필드 이름 근거 (코드베이스 grep 팩트체크)
- `shipment_no`: `src/lib/logistics/executeShipment.ts:113` (`shipment_no: finalShipmentNo`)
- `client_id`: `src/lib/logistics/executeShipment.ts:128` (`client_id: salesData.client_id ?? null`)
- `client_name`: `src/lib/logistics/executeShipment.ts:113` (`client_name: resolvedClientName`)
- `items_summary`: `src/services/logistics/dispatchBoard.ts:126` (`items_summary: s.items_summary || summarizeItems(s.items)`) 및 `src/lib/logistics/executeShipment.ts:115` (`items`)

출하 문서(`Shipments/{id}`)에 필드가 존재하지 않을 경우 `null`로 안전하게 기본값 처리되며, `undefined` 쓰기는 원천 차단되었습니다.

## 3. verify 실제 출력 및 종료 코드
- 종료 코드: exit 0

```text
[Error Leak Guard] 에러 원문 노출 매치 건수: 94 (기준선: 94)
[Error Leak Guard] PASS: 에러 원문 노출 래칫 기준선 검사를 통과했습니다.

 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-dsp-b-f1

 Test Files  34 passed (34)
      Tests  256 passed (256)
   Start at  13:03:31
   Duration  2.91s (transform 6.26s, setup 0ms, import 19.85s, tests 777ms, environment 5ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```

## 4. 처리하지 못한 항목
- 없음 (모든 요구사항 완료)

## 5. 범위 밖이라 안 고친 발견 사항
- 없음
