# MC7 REPORT

## 변경 요약 (3줄)
1. `POST /api/production/mrp-calculate` 엔드포인트를 410 Gone (code: `USE_MRP_EXPLODE`) 응답으로 교체하여 레거시 자재소요 경로를 공식 폐기했습니다.
2. 미사용 DB 의존성(`getAdminDb`, `FieldValue`, `listCompanyItems`)을 제거하고 인증 실패(401) 외 모든 요청에서 DB 접근 0회를 보장했습니다.
3. `route.test.ts`의 기존 422 및 표준 계산 경로를 대체하여 미인증 401 유지 및 인증 시 410 반환과 DB 호출 0회를 검증했습니다.

## 줄 수 전후
- `src/app/api/production/mrp-calculate/route.ts`: 211줄 -> 23줄 (-188줄)
- `src/app/api/production/mrp-calculate/route.test.ts`: 148줄 -> 73줄 (-75줄)

## verify 실행 결과 (끝 10줄)
```
[Error Leak Guard] 에러 원문 노출 매치 건수: 94 (기준선: 94)
[Error Leak Guard] PASS: 에러 원문 노출 래칫 기준선 검사를 통과했습니다.

 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-mc7

 Test Files  24 passed (24)
      Tests  103 passed (103)
   Start at  03:11:14
   Duration  7.92s (transform 2.32s, setup 0ms, import 71.49s, tests 1.86s, environment 5ms)

[Line Guard] 200줄 초과 파일 개수: 27 (기준선: 28)
[Line Guard] PASS: 기준선을 27로 낮출 수 있습니다. (현재: 27 / 기존 기준선: 28)
```
