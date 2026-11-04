# REPORT_A-USG-F1

- 작업: A-USG-F1 — 관리자 앱 하네스 kst-guard 실패 1건 정정
- 대상: `src/components/usage-pricing/UsagePricingForm.tsx` 127행

## 1. 수정 파일 목록 (owns 대조)
- [x] `src/components/usage-pricing/UsagePricingForm.tsx` (127행 숫자 표기 `new Intl.NumberFormat('ko-KR').format(limit.max)` 적용)
- [x] `REPORT_A-USG-F1.md`

## 2. verify 실제 실행 결과 (exit code 0)
명령:
`node scripts/harness/kst-guard.mjs && node A:/안티그래비티/코빌원/MY-DB/scripts/harness/view-inline-guard.mjs --root . && node A:/안티그래비티/코빌원/MY-DB/scripts/harness/modal-portal-guard.mjs --root . && npx tsc --noEmit -p . && npx eslint --max-warnings 0 src/components/usage-pricing/UsagePricingForm.tsx && npx vitest run src/components/usage-pricing`

출력:
```text
[kst-guard] 실측치: A(toLocale)=0, B(+9h)=0, C(JSX toISO)=0
[kst-guard] 기준선: A=0, B=0, C=0
[kst-guard] PASS: KST 래칫 기준선 검사를 통과했습니다.
PASS view-inline guard: 0 violations found
[Modal Portal] PASS: 934 files scanned, 0 unportaled modal elements (allowed baseline: 8 in 7 files)

 RUN  v4.1.10 A:/안티그래비티/코빌원/COBIL-admin-a-usg-f1

 Test Files  1 passed (1)
      Tests  11 passed (11)
   Start at  04:10:46
   Duration  335ms (transform 36ms, setup 0ms, import 55ms, tests 6ms, environment 0ms)
```

## 3. 처리하지 못한 항목
- 없음

## 4. 범위 밖이라 안 고친 발견 사항
- 없음
