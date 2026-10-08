# INT8 보고서 — 은행 엑셀 양식 자동 인식

## 1. 변경 요약 (owns 대조)
- `src/lib/bank/bankLayoutDetect.ts`: 머리글 정규화(`normalizeHeader`), 표준 열 매핑(`canonicalHeader`), 머리글 행 자동 탐지(`detectHeaderRow`, 최대 30행 스캔), 행 데이터 키 정규화(`remapRow`) 순수 함수 구현 (Firestore 및 ExcelJS 의존 없음).
- `src/lib/bank/bankLayoutDetect.test.ts`: 단위/공백/특수문자 제거, 동의어 표 전수 매칭, '잔액' 등 비표준 열 제외 및 정확 일치, 머리글 탐지(1행, 6행, 부재, 31행 초과), 중복 키 우선순위 보존 단위 테스트 19건 작성.
- `src/app/api/finance/fallback/services/bankProcessor.ts`: 상단 최대 30행을 스캔하여 머리글 행 자동 인식 및 `worksheetToJson`에 `headerRowIndex` 전달, 파싱 결과 각 행에 `remapRow` 적용, 실패 행 보고용 `rowNumber`를 `i + headerRow + 1`로 보정하여 실제 엑셀 행 번호와 일치시킴.
- `src/app/api/finance/fallback/services/bankProcessor.layout.test.ts`: 메모리 버퍼 기반 국민은행형(상단 5행 계좌정보 + 6행 머리글), 신한은행형, 기존 1행 머리글, 날짜 파싱 오류 행 번호 일치 검증 및 Firestore 쓰기 호출 단언 통합 테스트 4건 작성.
- `REPORT_INT8.md`: 변경 요약 및 검증 결과 기록.

## 2. verify 실행 결과 (exit 0)
```
[Error Leak Guard] 에러 원문 노출 매치 건수: 93 (기준선: 94)
[Error Leak Guard] PASS: 기준선을 93로 낮출 수 있습니다. (현재: 93 / 기존: 94)

 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-int8


 Test Files  11 passed (11)
      Tests  85 passed (85)
   Start at  00:49:53
   Duration  3.73s (transform 1.22s, setup 0ms, import 14.62s, tests 1.77s, environment 3ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```

## 3. 미처리 항목
- 없음 (전체 항목 완료)

## 4. 범위 밖 발견 사항
- 없음 (owns 파일 외 변경 없음)
