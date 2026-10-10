# REPORT PX-5d — 택배 자동 처리 크론 ③ 추적 단계 + ④ 정리 단계 + 적체 경보

## 1. 수정 파일 목록 (owns 대조)
- `src/services/logistics/parcelCron/trackingStage.ts` (191줄 <= 200줄)
- `src/services/logistics/parcelCron/trackingStage.test.ts` (185줄 <= 200줄)
- `src/services/logistics/parcelCron/cleanupStage.ts` (79줄 <= 200줄)
- `src/services/logistics/parcelCron/cleanupStage.test.ts` (174줄 <= 200줄)
- `src/services/logistics/parcelCron/parcelBacklog.ts` (83줄 <= 200줄)
- `src/services/logistics/parcelCron/parcelBacklog.test.ts` (141줄 <= 200줄)
- `REPORT_PX-5d.md`

## 2. 항목별 구현 및 검증 결과

### ⑴ trackingStage.ts (크론 ③ 자동 추적)
- `collectionGroup('Shipments').where('tracking_next_at', '<=', nowMs).orderBy('tracking_next_at').limit(40)` 쿼리.
- `system_config/global_apis` 1회 조회 후 `selectAdapter` 적용. 설정 미활성화(`manual`) 시 `{ok:true, processed:0, skipped:n}` 반환 및 시각 보존.
- 항목마다 트랜잭션 기반 15분 리스 획득 (`tracking_next_at = nowMs + 15분`). 경합 시 1회분만 추적 실행.
- 출하 내 종료(`DELIVERED`, `RETURNED`) 제외 미완료 송장을 트랜잭션 밖에서 `withItemTimeout`으로 순서대로 `track`.
- 한 건이라도 상태 획득 시: `mergeTrackingInTx` 공용 병합 실행 + 같은 트랜잭션에서 `tracking_fail_count: 0` 초기화.
- 전부 실패·시간 초과 시: `tracking_fail_count + 1`. 3회 이하면 `tracking_next_at = nowMs + 1시간`, 4회째(초과)면 `nextTrackingAt`으로 내일 09:00 KST 또는 null 예약 및 `tracking_fail_count: 0` 리셋.
- 남은 예산 1초 미만 시 루프 종료 및 잔여 건수 `skipped` 처리.
- 코인 차감 코드 배제 (자동 추적은 완전 무료).

### ⑵ cleanupStage.ts (크론 ④ 정리 단계)
- ⓐ 수령인 정리: `collectionGroup('WaybillIssues').where('recipient_purge_at', '<=', nowMs).limit(100)` 조회 후 일괄 배치로 `recipient: null, recipient_purge_at: null` 적용 (D25 규격).
- ⓑ 만료 기록 삭제: 100건 한도로 `collectionGroup('System_Idempotency_Logs')` 대상 숫자형(`expires_at <= nowMs`) 및 Date형(`expires_at <= new Date(nowMs)`) 2개 쿼리를 실행하여 배치 삭제 (타입 섞임 방지 및 250건 3회 분할 삭제 대응).
- ⓒ 잔여 예산 500ms 이상 시 `checkParcelBacklog` 호출.
- 반환값 `processed = purgedCount + deletedCount`.

### ⑶ parcelBacklog.ts (적체 모니터링 및 경보)
- `Shipments` (지연 > 2시간) `count()`와 `WaybillIssues` (기한 경과 수령인) `count()` 집계.
- 임계치(추적 100건, 수령인 500건) 파일 상단 상수 선언.
- 초과 시 트랜잭션으로 `AdminMetrics/parcel_tracking` 문서 조회 후, 오늘(`alerted_kst_date === todayKst`) 미경보 상태일 때만 평면 필드로 기록 및 1회 한정 `sendSecurityAlert` 디스패치.
- 경보 메시지에는 개인정보(수령인 성명, 주소, 연락처) 및 운송장 번호를 배제하고 오직 건수 숫자만 포함.

## 3. System_Idempotency_Logs 위치 확인 및 컬렉션 그룹 채택 근거
- 기존 쓰기 코드 확인 결과:
  - `src/lib/logistics/parcelIdempotencyLog.ts:88~91`: `db.collection('Companies').doc(cc).collection('System_Idempotency_Logs').doc(logId)`
  - `src/services/usage/meteredUsage.ts:31`: `companyRef.collection('System_Idempotency_Logs').doc(logId)`
  - `src/services/purchase.service.ts:23`, `src/services/sales.service.ts:75` 등 전사 공통으로 회사(`Companies/{cc}`) 하위 서브컬렉션으로 적재됨.
- 따라서 최상위 `collection(...)` 대신 멀티 테넌트 전수 정리를 위해 `collectionGroup('System_Idempotency_Logs')` 쿼리가 필수이며 이를 정확히 채택함.

## 4. verify 실행 결과 (끝 10줄)
```
 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-px-5d


 Test Files  57 passed (57)
      Tests  304 passed (304)
   Start at  14:14:15
   Duration  7.12s (transform 8.16s, setup 0ms, import 63.38s, tests 1.48s, environment 14ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```
- exit code: 0 (전체 게이트 통과)

## 5. 범위 밖 발견 사항 및 미수행 항목
- 미수행 항목: 없음 (요구사항 100% 이행)
- 범위 밖 발견 사항: 없음
