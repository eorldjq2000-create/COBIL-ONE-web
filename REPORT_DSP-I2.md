# REPORT DSP-I2: 택배 청구서(엑셀) 올리기·송장 자동 맞춤

## 1. 개요 및 구현 완료 항목
- **순수 맞춤 로직 (`src/lib/logistics/freightMatch.ts`)**:
  - `parseBillAmount`: 정수 원화 파싱, 쉼표·공백·'원' 제거 후 검증, 반올림 없음, 상한 999,999,999.
  - `matchParcelBill`: 송장 정규화(`normalizeTrackingNo`), BAD_TRACKING -> DUPLICATE -> BAD_AMOUNT -> LEDGER_DUPLICATE -> NOT_FOUND -> apply 순 판정.
  - `decideBillRow`: 장부 null(신규 채움 및 확인) / 금액 일치(확인) / 금액 불일치(확인 해제) 3가지 분기.
- **엑셀 시트 파서 (`src/lib/logistics/freightBillSheet.ts`)**:
  - zip 매직 바이트(PK) 검사 및 최대 2MB/5,000행 제한.
  - 1~30행 머리글 탐색 우선순위 키워드 매칭, 동일 열 후보 방어.
  - 미발견 시 첫 비어 있지 않은 행의 headers 반환.
- **가져오기 서비스 (`src/services/logistics/freightBillImport.ts`)**:
  - `sha256(month + '\n' + bytes)` 기반 멱등 키(앞 32자) 생성 및 기존 import 문서 확인 시 쓰기 0 반환.
  - 마감월(`FreightMonthCloses/{month}`) 검증(409 MONTH_CLOSED).
  - 500건 단위 트랜잭션 청크 처리, 장부/출하 문서 조회 후 일괄 갱신/생성.
  - 최종 Import 기록 트랜잭션 생성 및 경합 방어.
- **API 라우트 (`src/app/api/logistics/freight/parcel/import/route.ts`)**:
  - `runFreightRoute` 기반 'W' 권한 검증.
  - `Content-Length` 3MB 초과 사전 차단(413), 폼 파싱 및 파일 2MB 초과 검증(413).

## 2. 청크 도중 마감 시 부분 반영 동작
- 대용량 데이터(500건 초과)의 경우 500건 단위로 트랜잭션을 분할 실행합니다.
- 만약 앞선 청크가 커밋된 후 다음 청크 실행 직전/도중에 해당 월이 마감되면, 해당 트랜잭션에서 `FreightMonthCloses/{month}` 조회를 통해 409 `MONTH_CLOSED` 에러가 발생하여 후속 청크 쓰기는 중단(쓰기 0)됩니다.
- 이때 이미 반영된 앞선 청크는 롤백되지 않고 유지되며, 이후 월 마감이 해제되거나 동일 파일을 재업로드할 경우 쓰기 로직이 멱등하게 설계되어 있으므로 안전하게 나머지 청크를 이어서 반영할 수 있습니다.

## 3. 수정 파일 목록 (owns 대조)
수정 및 생성된 파일 전체가 `owns` 목록과 100% 일치합니다.
- `src/lib/logistics/freightMatch.ts`
- `src/lib/logistics/freightMatch.test.ts`
- `src/lib/logistics/freightBillSheet.ts`
- `src/lib/logistics/freightBillSheet.test.ts`
- `src/services/logistics/freightBillImport.ts`
- `src/services/logistics/freightBillImport.test.ts`
- `src/app/api/logistics/freight/parcel/import/route.ts`
- `src/app/api/logistics/freight/parcel/import/route.test.ts`
- `REPORT_DSP-I2.md`

## 4. 미처리 항목 및 범위 밖 발견 사항
- 처리하지 못한 항목: 없음 (계획된 모든 요구사항 100% 구현 완료).
- 작업 중 발견했으나 고치지 않은 것: 없음.

## 5. Verify 실제 실행 결과 (Exit Code 0)
```
[Error Leak Guard] 에러 원문 노출 매치 건수: 94 (기준선: 94)
[Error Leak Guard] PASS: 에러 원문 노출 래칫 기준선 검사를 통과했습니다.
[kst-guard] 실측치: A(toLocale)=85, B(+9h)=2, C(JSX toISO)=1
[kst-guard] 기준선: A=86, B=2, C=1
[kst-guard] PASS (개선 감지): 기준선을 다음으로 낮출 수 있습니다 -> A: 85 (기준선 86)

 RUN  v4.1.12 A:/안티그래비티/코빌원/MY-DB-dsp-i2

 Test Files  146 passed (146)
      Tests  939 passed (939)
   Start at  10:26:19
   Duration  15.42s (transform 11.07s, setup 0ms, import 128.93s, tests 7.79s, environment 26ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```
- exit code: 0
