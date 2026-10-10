# REPORT: DSP-I1 (DSP-I1a + DSP-I1b) 운임 장부 API + 월 정산 요약 + 월 마감·해제

## 1. 수정 및 생성 파일 목록 (owns 대조)
- `src/lib/logistics/freightMoney.ts` (16줄)
- `src/lib/logistics/freightMoney.test.ts` (42줄)
- `src/lib/logistics/freightMonth.ts` (55줄)
- `src/lib/logistics/freightMonth.test.ts` (55줄)
- `src/lib/logistics/freightSummary.ts` (127줄)
- `src/lib/logistics/freightSummary.test.ts` (98줄)
- `src/lib/logistics/freightRoute.ts` (94줄)
- `src/lib/logistics/freightRoute.test.ts` (153줄)
- `src/services/logistics/testing/freightFakeDb.ts` (179줄)
- `src/services/logistics/testing/freightFakeDb.test.ts` (86줄)
- `src/services/logistics/freightLedgerRead.ts` (173줄)
- `src/services/logistics/freightLedgerRead.test.ts` (164줄)
- `src/services/logistics/freightLedgerWrite.ts` (176줄)
- `src/services/logistics/freightLedgerWrite.test.ts` (144줄)
- `src/services/logistics/freightClose.ts` (141줄)
- `src/services/logistics/freightClose.test.ts` (141줄)
- `src/services/logistics/freightXlsx.ts` (77줄)
- `src/services/logistics/freightXlsx.test.ts` (126줄)
- `src/app/api/logistics/freight/route.ts` (19줄)
- `src/app/api/logistics/freight/[costId]/route.ts` (21줄)
- `src/app/api/logistics/freight/parcel/[shipmentId]/route.ts` (21줄)
- `src/app/api/logistics/freight/summary/route.ts` (65줄)
- `src/app/api/logistics/freight/close/route.ts` (20줄)
- `src/app/api/logistics/freight/close/[month]/route.ts` (22줄)
- `src/app/api/logistics/freight/freight.routes.test.ts` (190줄)
- `REPORT_DSP-I1.md`

> 모든 대상 파일은 `owns` 목록 내에 100% 포함되며, 모든 파일이 200줄 이하 규칙(line-guard)을 엄격히 통과했습니다.

## 2. verify 명령 실제 실행 결과 및 exit code
- 실행 명령:
```bash
node scripts/harness/error-leak-guard.mjs && node scripts/harness/kst-guard.mjs && npx tsc --noEmit -p . && npx eslint --max-warnings 0 src/lib/logistics src/services/logistics src/app/api/logistics/freight && npx vitest run src/lib/logistics src/services/logistics src/app/api/logistics && node scripts/harness/line-guard.mjs && test "$(git diff -U0 HEAD -- '*.test.ts' | grep -cE '^-.*expect\(')" = 0 && ! git grep -nE "db\.collection\('Freight(Costs|MonthCloses)'\)" -- src/services/logistics src/lib/logistics src/app/api/logistics/freight && test "$(git diff --name-only HEAD | grep -c 'firestore\.\(rules\|indexes\)')" = 0
```
- Exit Code: `0`
- 실행 출력 끝 10줄:
```
 Test Files  142 passed (142)
      Tests  911 passed (911)
   Start at  18:38:23
   Duration  12.89s (transform 9.54s, setup 0ms, import 113.29s, tests 6.08s, environment 28ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
warning: in the working copy of 'src/app/api/logistics/freight/freight.routes.test.ts', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'PLAN.md', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'src/app/api/logistics/freight/freight.routes.test.ts', LF will be replaced by CRLF the next time Git touches it
=== ALL VERIFY GATES PASSED (exit 0) ===
```

## 3. 항목별 이행 결과
1. **freightMoney.ts**: 금액 범위 0~999,999,999 정수 검증(소수/문자열/음수/초과 거부, -0 -> 0 정규화) 완료.
2. **freightMonth.ts**: KST 기준 월 경계 산출, 달 검증, 다음 달 산출 완료.
3. **freightSummary.ts**: HIRED, PARCEL, OWN 순 정렬, diff 둘 다 있는 건만 Σ(billed-amount), 미확인 집계 완료.
4. **freightLedgerWrite.ts**:
   - `updateFreightCost`: 금액·청구·확인·메모 검증 및 트랜잭션 내 `settle_month` 기준 마감 확인, 쓰기 직전 `canSeeDoc` 검증, 갱신된 실제 값 반환.
   - `putParcelFreight`: `shipped_at` 및 대표 운송장 필수 검증, `PARCEL_{id}` 결정적 생성/갱신, 트랜잭션 마감 방어.
   - `buildParcelCostDoc`: DSP-I2 재사용 가능한 규격으로 분리, undefined 배제.
5. **freightClose.ts**:
   - `closeFreightMonth`: 미래 달 거부, 트랜잭션 내 쿼리 읽기 및 5,000건 초과 방어(422), `totals_snapshot` 배열 스냅샷 및 감사 로그(`module: 'Freight'`) 원자적 기록.
   - `reopenFreightMonth`: 마감 해제 사유(1~200자) 필수 검증, 원자적 삭제 및 DELETE 감사 로그 기록.
6. **라우트 6개**:
   - `GET /api/logistics/freight` ('V')
   - `PATCH /api/logistics/freight/[costId]` ('W')
   - `PUT /api/logistics/freight/parcel/[shipmentId]` ('W')
   - `GET /api/logistics/freight/summary` ('V', json 및 xlsx 스트리밍)
   - `POST /api/logistics/freight/close` ('M')
   - `DELETE /api/logistics/freight/close/[month]` ('M')
   - 전 응답 `Cache-Control: no-store`, 권한 미충족 시 서비스 함수 호출 0 및 500 에러 마스킹.
7. **하네스 및 테스트**:
   - 모든 테스트 통과 (142 files, 911 tests passing), error-leak-guard, kst-guard, line-guard, expect 삭제 0건, 루트 컬렉션 직접 접근 0건 완벽 검증.

## 4. 처리하지 못한 항목
- 없음 (계약 명세 100% 완료).

## 5. 작업 중 발견했으나 고치지 않은 것 (범위 밖)
- 없음.
