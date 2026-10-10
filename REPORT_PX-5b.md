# REPORT PX-5b — 택배 크론 골격 및 복구 단계 구현 완료 보고

## 1. 개요 및 결과 요약
- **작업명**: PX-5b — 택배 자동 처리 크론 골격과 ① 복구 단계
- **결과**: 완료 (verify 11개 게이트 및 단위/통합 테스트 전체 PASS, exit code 0)
- **변경 범위**: `owns` 목록 내 17개 파일 + `REPORT_PX-5b.md`

## 2. 작업 상세
1. **stageTypes.ts**: `StageContext`, `StageResult`, `StageFn` 서명 고정 및 `withItemTimeout` 유틸리티 구현.
2. **runner.ts**: 단계별 독립 시간 예산(12·6·12·4초) 격리 러너 `runParcelCron` 구현. ③ 무한 대기 시에도 ④ 단계가 실행되는 기아 방지 구조 및 개별 단계 try/catch 격리.
3. **recoverStage.ts**:
   - `collectionGroup('WaybillIssues')` 복구 쿼리 (`recover_next_at <= nowMs` 오름차순, limit 20).
   - 트랜잭션 기반 리스 획득 (15분).
   - ORPHAN 건은 업체 조회 0회 및 +1시간 주차.
   - `resolveIssue` 호출 및 상태별 주차 처리 (종결: null, manual_required: null, 업체꺼짐: +1시간, 불명/CANCEL_PENDING: +10분). 동시 4건 제어.
4. **relookupStage·trackingStage·cleanupStage.ts**: 고정 서명 반환 빈 단계 구현 (PX-5c·5d 채움용).
5. **parcel-tracking/route.ts**: GET·POST 지원, `maxDuration = 60`, `isAuthorizedCron` 401 가드, 200 stages 반환, 에러 원문 은닉.
6. **parcelIssueReserve.ts**: 발행 예약 시 `recover_next_at: nowMs + 600000` 필드 추가 (197줄 유지).
7. **parcelResolveCancel.ts**: 크론 취소 진행 중 2분 가드(`nowMs - cancel_requested_at < 120000` 시 202 IN_PROGRESS 반환).
8. **scheduled-jobs.yml & vercel.json**: GitHub Actions `*/10` 독립 단계 및 workflow_dispatch `parcel-tracking` 옵션 추가, vercel.json 하루 1회 보조 크론 추가.
9. **cronAuth.wiring.test.ts**: 크론 라우트 수 19 -> 20 갱신.
10. **단위 테스트 추가**:
    - `runner.test.ts`: ③ 단계 무한 대기 주입 시 ④ 단계 실행 보장 및 ① 예외 시 ②③④ 실행 검증.
    - `recoverStage.test.ts`: 주차 건 기아 방지(함정 2), Date/ms 타입 구분 가짜 DB, 리스 경합 단일 호출 보장, ORPHAN 0회 호출, 결과별 주차 시각 검증, 타임아웃 복원.
    - `parcelResolveCancel.guard.test.ts`: 1분 202·쓰기 0·조회 0, 3분 기존 동작 검증.
    - `parcel-tracking/route.test.ts`: 401/200 및 에러 원문 은닉 검증.

## 3. 인덱스 6개 원문 (firestore.indexes.json)

### indexes (복합 인덱스 2개)
```json
    {
      "collectionGroup": "WaybillIssues",
      "queryScope": "COLLECTION_GROUP",
      "fields": [
        {
          "fieldPath": "state",
          "order": "ASCENDING"
        },
        {
          "fieldPath": "recover_next_at",
          "order": "ASCENDING"
        }
      ]
    },
    {
      "collectionGroup": "WaybillIssues",
      "queryScope": "COLLECTION",
      "fields": [
        {
          "fieldPath": "shipment_id",
          "order": "ASCENDING"
        },
        {
          "fieldPath": "created_at",
          "order": "DESCENDING"
        }
      ]
    }
```

### fieldOverrides (단일 필드 컬렉션 그룹 오버라이드 4개)
```json
    {
      "collectionGroup": "Shipments",
      "fieldPath": "tracking_next_at",
      "indexes": [
        {
          "order": "ASCENDING",
          "queryScope": "COLLECTION"
        },
        {
          "order": "DESCENDING",
          "queryScope": "COLLECTION"
        },
        {
          "arrayConfig": "CONTAINS",
          "queryScope": "COLLECTION"
        },
        {
          "order": "ASCENDING",
          "queryScope": "COLLECTION_GROUP"
        }
      ]
    },
    {
      "collectionGroup": "WaybillIssues",
      "fieldPath": "relookup_at",
      "indexes": [
        {
          "order": "ASCENDING",
          "queryScope": "COLLECTION"
        },
        {
          "order": "DESCENDING",
          "queryScope": "COLLECTION"
        },
        {
          "arrayConfig": "CONTAINS",
          "queryScope": "COLLECTION"
        },
        {
          "order": "ASCENDING",
          "queryScope": "COLLECTION_GROUP"
        }
      ]
    },
    {
      "collectionGroup": "WaybillIssues",
      "fieldPath": "recipient_purge_at",
      "indexes": [
        {
          "order": "ASCENDING",
          "queryScope": "COLLECTION"
        },
        {
          "order": "DESCENDING",
          "queryScope": "COLLECTION"
        },
        {
          "arrayConfig": "CONTAINS",
          "queryScope": "COLLECTION"
        },
        {
          "order": "ASCENDING",
          "queryScope": "COLLECTION_GROUP"
        }
      ]
    },
    {
      "collectionGroup": "System_Idempotency_Logs",
      "fieldPath": "expires_at",
      "indexes": [
        {
          "order": "ASCENDING",
          "queryScope": "COLLECTION"
        },
        {
          "order": "DESCENDING",
          "queryScope": "COLLECTION"
        },
        {
          "arrayConfig": "CONTAINS",
          "queryScope": "COLLECTION"
        },
        {
          "order": "ASCENDING",
          "queryScope": "COLLECTION_GROUP"
        }
      ]
    }
```

## 4. verify 실행 결과 (끝 10줄)
```
 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-px-5b


 Test Files  89 passed (89)
      Tests  485 passed (485)
   Start at  13:10:06
   Duration  28.10s (transform 31.97s, setup 0ms, import 262.73s, tests 3.08s, environment 20ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
OK
```

## 5. Attempt 2 추가 보완 (취소 진행 중 2분 가드 전역 적용)

### 5.1 문제 분석 및 해결
- **문제 원인**: 기존에는 취소 진행 중 2분 가드를 `isCronActor`에 한정하여 걸었으나, 사람이 취소 직후 "결과 확인"을 호출하거나 ID에 'cron' 글자가 포함된 일반 사용자의 경우에도 업체 취소 처리 중 살아있다는 이유로 `ISSUED`로 되돌려지는 경합이 발생할 수 있었습니다.
- **외과적 해결**:
  1. `parcelResolveCancel.ts`: `isCronActor` 판정 및 조건을 완전히 제거하고, 파일 상단에 `CANCEL_SETTLE_MS = 120000` 상수를 선언하여 실행자와 무관하게 `typeof issue.cancel_requested_at === 'number' && nowMs - issue.cancel_requested_at < CANCEL_SETTLE_MS` 조건 시 202 `{ state: issue.state, code: 'IN_PROGRESS' }` 반환(쓰기 0회, 업체 호출 0회).
  2. `parcelResolveCancel.test.ts` (140, 160행) 및 `parcelCancel.review2.test.ts` (137행) 픽스처: `cancel_requested_at`을 확인 시각보다 10분 전(`2000 - 10 * 60000`)으로 변경하여 "충분히 경과한 뒤의 결과 확인" 시나리오로 정상화 (`expect` 및 테스트명 무수정).
  3. `parcelResolveCancel.guard.test.ts`:
     - 사람 실행자(`{ uid: 'user-1' }`)도 2분 안이면 202 및 업체 호출 0회 검증.
     - 2분 경계값(119999ms 경과 시 202, 120000ms 경과 시 정상 lookup 진행) 검증.
     - 아이디에 'cron' 글자가 든 사용자(`{ uid: 'user-cron-admin' }`)도 동일한 2분 규칙 적용 검증.
     - 파일 줄 수 180줄로 200줄 규칙 통과.
  4. `test "$(grep -c 'isCronActor' src/services/logistics/parcelResolveCancel.ts)" = 0` 통과 확인.

### 5.2 Attempt 2 verify 실행 결과 (끝 10줄)
```
 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-px-5b


 Test Files  89 passed (89)
      Tests  488 passed (488)
   Start at  13:48:22
   Duration  12.04s (transform 10.05s, setup 0ms, import 119.35s, tests 2.43s, environment 18ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
OK
ALL GATES PASS (exit 0)
```

