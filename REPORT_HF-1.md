# REPORT_HF-1: 신고 서식 정의 9종·등록부·무결성 시험

## 1. 수정 및 생성 파일 목록 (owns 대조)
- src/lib/hr/filing/forms/types.ts
- src/lib/hr/filing/forms/index.ts
- src/lib/hr/filing/forms/index.test.ts
- src/lib/hr/filing/forms/submitGuides.ts
- src/lib/hr/filing/forms/COMWEL_ACQ_2026.ts
- src/lib/hr/filing/forms/COMWEL_LOSE_2026.ts
- src/lib/hr/filing/forms/COMWEL_WAGE_TOTAL_2026.ts
- src/lib/hr/filing/forms/COMWEL_DAILY_WORK_2026.ts
- src/lib/hr/filing/forms/NPS_ACQ_2026.ts
- src/lib/hr/filing/forms/NPS_LOSE_2026.ts
- src/lib/hr/filing/forms/NHIS_ACQ_2026.ts
- src/lib/hr/filing/forms/NHIS_LOSE_2026.ts
- src/lib/hr/filing/forms/NTS_WITHHOLDING_2026.ts
- REPORT_HF-1.md
(owns 외 변경 파일 없음)

## 2. 서식별 열 수
- COMWEL_ACQ_2026: 5열
- COMWEL_LOSE_2026: 4열
- COMWEL_WAGE_TOTAL_2026: 5열
- COMWEL_DAILY_WORK_2026: 7열
- NPS_ACQ_2026: 5열
- NPS_LOSE_2026: 4열
- NHIS_ACQ_2026: 5열
- NHIS_LOSE_2026: 4열
- NTS_WITHHOLDING_2026: 11열

## 3. verify 실행 결과 (exit code: 0)
```
 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-hf-1

 Test Files  19 passed (19)
      Tests  138 passed (138)
   Start at  05:00:11
   Duration  1.36s (transform 3.22s, setup 0ms, import 4.26s, tests 255ms, environment 3ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
OK
```

## 4. 처리하지 못한 항목
- 없음

## 5. 범위 밖이라 안 고친 발견 사항
- 없음
