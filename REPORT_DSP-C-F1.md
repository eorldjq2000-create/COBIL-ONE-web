# REPORT_DSP-C-F1

## 1. 개요
- 작업명: DSP-C-F1 — 운임 장부·월 마감 문서를 회사 하위로 정정
- 변경 목적: 한 회사의 월 마감이 모든 회사의 출발·취소를 MONTH_CLOSED로 막는 격리 결함 정정 및 운임 장부 문서의 테넌트 격리(`Companies/{cc}/FreightCosts/...`) 보장

## 2. 수정한 파일 목록 (owns 대조)
- [x] `src/services/logistics/dispatchRelease.ts` (owns)
  - 96행: `db.collection('FreightMonthCloses').doc(settleMonth)` -> `db.collection('Companies').doc(cc).collection('FreightMonthCloses').doc(settleMonth)`
  - 158행: `db.collection('FreightCosts').doc(\`SHEET_${id}\`)` -> `db.collection('Companies').doc(cc).collection('FreightCosts').doc(\`SHEET_${id}\`)`
- [x] `src/services/logistics/dispatchEnd.ts` (owns)
  - 88행: `db.collection('FreightMonthCloses').doc(sData.date.slice(0, 7))` -> `db.collection('Companies').doc(cc).collection('FreightMonthCloses').doc(sData.date.slice(0, 7))`
  - 123행: `tx.delete(db.collection('FreightCosts').doc(\`SHEET_${id}\`))` -> `tx.delete(db.collection('Companies').doc(cc).collection('FreightCosts').doc(\`SHEET_${id}\`))`
- [x] `src/services/logistics/dispatchRelease.test.ts` (owns)
  - 70행, 116행: 운임 조회 경로를 `Companies/c1/FreightCosts/SHEET_s1`로 수정
  - 76행: `writeTypes` 기대값 `create:FreightCosts` -> `create:Companies` 수정
- [x] `src/services/logistics/dispatchRelease.reject.test.ts` (owns)
  - 88행, 93행: 마감 문서 키를 `Companies/c1/FreightMonthCloses/...`로 수정
  - 158행: FreightCosts 접두사 검증을 `Companies/c1/FreightCosts/`로 수정
- [x] `src/services/logistics/dispatchEnd.cancel.test.ts` (owns)
  - 23행, 56행: 운임 문서 키 및 단언을 `Companies/COMP_A/FreightCosts/SHEET_sheet_1`로 수정
  - 32행: 마감 문서 키를 `Companies/COMP_A/FreightMonthCloses/2026-10`으로 수정
- [x] `src/services/logistics/dispatchFreightPath.test.ts` (owns, 신규 생성)
  - 출발: c1 출발 시 `Companies/c1/FreightCosts/SHEET_s1` 생성 및 루트 키 0개 검증
  - 회사 격리: c2 마감 시 c1 출발 성공, c1 마감 시 c1 출발 `MONTH_CLOSED` 409 및 쓰기 0 검증
  - 취소: c1 취소가 c1 운임만 지우고 동일 ID c2 운임 보존, c2 마감 시 c1 취소 성공, c1 마감 시 `MONTH_CLOSED` 및 쓰기 0 검증
  - 변형 입력: `date`(10-31, 11-01, 12-31)별 `settle_month`(2026-10, 11, 12) 및 마감 조회 경로 일치 검증
- [x] `REPORT_DSP-C-F1.md` (owns)

## 3. verify 실행 결과 (exit code: 0)
```
[Error Leak Guard] 에러 원문 노출 매치 건수: 94 (기준선: 94)
[Error Leak Guard] PASS: 에러 원문 노출 래칫 기준선 검사를 통과했습니다.
[kst-guard] 실측치: A(toLocale)=85, B(+9h)=2, C(JSX toISO)=1
[kst-guard] 기준선: A=86, B=2, C=1
[kst-guard] PASS (개선 감지): 기준선을 다음으로 낮출 수 있습니다 -> A: 85 (기준선 86)

 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-dsp-c-f1


 Test Files  88 passed (88)
      Tests  511 passed (511)
   Start at  17:55:24
   Duration  15.99s (transform 13.77s, setup 0ms, import 142.10s, tests 3.39s, environment 14ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
VERIFY ALL PASS
```

## 4. 미처리 항목 및 특이사항
- 미처리 항목: 없음 (계약된 모든 항목 완료)
- 범위 밖 미수정: PLAN.md 언급대로 운영 루트 컬렉션 데이터 이전은 클로드의 운영 상태 확인 후 진행 예정
