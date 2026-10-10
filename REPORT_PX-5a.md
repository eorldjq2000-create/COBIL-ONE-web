# REPORT_PX-5a — 택배 추적 "지금 조회" 병합·요금

## 1. 수정 파일 목록 (owns 대조)
- `src/services/logistics/trackingMerge.ts` (신규 생성, 131줄 — owns 일치)
- `src/services/logistics/trackingMerge.test.ts` (신규 생성, 150줄 — owns 일치)
- `src/services/logistics/trackingCharge.ts` (신규 생성, 178줄 — owns 일치)
- `src/services/logistics/trackingCharge.test.ts` (신규 생성, 158줄 — owns 일치)
- `src/app/api/logistics/shipments/[id]/tracking-refresh/route.ts` (수정, 전 180줄 → 후 137줄 — owns 일치)
- `src/app/api/logistics/shipments/[id]/tracking-refresh/route.charge.test.ts` (신규 생성, 174줄 — owns 일치)
- `REPORT_PX-5a.md` (신규 생성 — owns 일치)

## 2. 작업 결과 요약
1. **trackingMerge.ts**: `mergeTrackingInTx` 구현 완료. 트랜잭션 안에서 출하 문서를 다시 읽어 현재 남아있는 운송장 번호에만 결과 반영, UNKNOWN 상태 시 기존 값 유지, 이번 달 처음 조회된 송장 수(k)만큼 `UsageMonthly.parcel_tracking.count`에 increment 중첩 객체 반영 (`{ merge: true }`).
2. **trackingCharge.ts**: `planTrackingCharge`, `refundTrackingCharge`, `makeTrackingUnitKey`, `executeTrackingRefresh` 구현 완료. 월 문서 count 기반 basis 계산, 결정적 단위 키 기반 replay 방어, 잔액 부족 시 402 `INSUFFICIENT_COINS` 반환 및 쓰기 0회, 속도 제한(`checkParcelRequestLimit`) 429 Retry-After 매핑, 모든 조회 결과가 UNKNOWN인 경우 1회 환불 보장.
3. **route.ts 라인 수 경량화**: 138~165행을 `executeTrackingRefresh` 호출로 치환하여 파일 라인 수를 전 180줄에서 137줄로 축소(180줄 이하 제한 통과).
4. **테스트 100% 통과**:
   - `trackingMerge.test.ts` (6 passed)
   - `trackingCharge.test.ts` (5 passed)
   - `route.charge.test.ts` (4 passed)
   - 기존 `route.test.ts` (9 passed)
   - 전체 테스트 스위트 (65 test files, 401 tests passed)

## 3. verify 실제 출력 및 Exit Code
- Exit Code: `0`
- 출력 끝 15줄:
```
=== 5. Vitest ===

 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-px-5a

 Test Files  65 passed (65)
      Tests  401 passed (401)
   Start at  12:55:20
   Duration  6.77s (transform 7.17s, setup 0ms, import 62.21s, tests 1.53s, environment 11ms)

=== 6. Line Guard ===
[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
=== 7. Test Diff Guard ===
Removed expect count: 0
=== 8. Route Line Count Guard ===
Route lines: 137
=== ALL VERIFY GATES PASSED! ===
```

## 4. 못 한 항목
- 없음 (모든 항목 완료)

## 5. 범위 밖이라 안 고친 발견 사항
- 없음

## 6. attempt 2 작업 결과 (대체 경로 셋 제거 및 목 보완)
1. **대체 경로 셋 완전 제거**:
   - `src/services/logistics/trackingCharge.ts`: `if (db.runTransaction)` 분기 제거(속도 제한 및 사전 차감 트랜잭션 무조건 실행), `runTx` 흉내 함수 제거(`db.runTransaction` 직접 호출).
   - `src/services/logistics/trackingMerge.ts`: `fallbackShipData` 인자 및 사용처 완전 제거. 트랜잭션 안에서 출하가 없으면(`!shipSnap?.exists`) 쓰기 0회로 종료하고 `notFound: true` 반환.
   - `src/services/logistics/trackingCharge.ts`: `mergeRes.notFound` 시 이미 차감했으면 `refundTrackingCharge` 1회 호출 후 404 `SHIPMENT_NOT_FOUND` 반환.
   - 3개 패턴 검증: `test "$(cat src/services/logistics/trackingCharge.ts src/services/logistics/trackingMerge.ts | grep -cE 'db\.runTransaction \?|if \(db\.runTransaction\)|fallbackShipData')" = 0` (0건 일치 확인).
2. **기존 route.test.ts 목 보완**:
   - `route.test.ts`의 `db` 목에 `runTransaction` 구현 추가. 기존 `expect(` 줄 삭제/변경 0건, 기존 it 이름 변경 0건으로 기존 9개 시험 100% 통과.
   - 라인 수: 186줄 (200줄 이하 준수).
3. **신규 시험 추가 (route.charge.test.ts)**:
   - 5. 트랜잭션 안에서 출하가 사라졌으면 404 `SHIPMENT_NOT_FOUND`·병합 쓰기 0·차감했으면 반환 1회 통과.
   - 6. 속도 제한 초과 429 가 db 목 모양과 무관하게 항상 동작 통과.
   - 라인 수: 173줄 (200줄 이하 준수).
4. **전체 verify 결과 및 출력**:
   - Exit Code: `0`
   - 출력 요약:
   ```
   [Error Leak Guard] PASS: 에러 원문 노출 래칫 기준선 검사를 통과했습니다.
   [kst-guard] PASS: KST 래칫 기준선 검사를 통과했습니다.
   npx tsc --noEmit -p . : Exit Code 0
   npx eslint --max-warnings 0 : Exit Code 0
   Vitest: Test Files 65 passed (65), Tests 403 passed (403)
   [Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28) - PASS
   Test Diff Guard (Deleted expect count): 0
   Route Line Count: 137줄 (<= 180줄)
   ALL_VERIFY_GATES_PASSED
   ```
