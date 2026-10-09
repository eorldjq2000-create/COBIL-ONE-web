# REPORT E-4b-F1

- 수정 파일: `src/app/api/scm/edi/partners/isolation.secret.test.ts` (owns 일치)
- 정정 내역: `companyCode` -> `company_code` 6곳 정정 (10, 31, 39, 80, 99, 120행)

## verify 결과 (exit 0)

명령:
`npx eslint --max-warnings 0 src/app/api/scm/edi src/services/scm/edi && npx vitest run src/app/api/scm/edi/partners/isolation.secret.test.ts && npx tsc --noEmit -p .`

끝 10줄:
```
 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-e-4b


 Test Files  1 passed (1)
      Tests  3 passed (3)
   Start at  05:14:30
   Duration  444ms (transform 134ms, setup 0ms, import 247ms, tests 9ms, environment 0ms)
```
