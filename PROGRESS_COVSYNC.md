# PROGRESS_COVSYNC — 동기화 실행기·아웃박스 릴레이 동작 테스트 결과

## 1. 개요
- 작업 목적: 코빌원 품질·운영 커버리지 보강 2차 (줄 커버리지 0%였던 3개 핵심 데이터 릴레이 모듈에 소스 수정 없이 동작 테스트 추가)
- 대상 파일:
  - `src/app/api/sync/universal/syncExecutor.ts`
  - `src/app/api/cron/outbox-relay/outboxPostgresRelay.ts`
  - `src/app/api/cron/outbox-relay/outboxFirestoreRelay.ts`
- 신규 작성 테스트 파일 (각 200줄 이하 엄수):
  - `src/app/api/sync/universal/syncExecutor.behavior.test.ts` (142줄)
  - `src/app/api/sync/universal/syncExecutor.behavior2.test.ts` (150줄)
  - `src/app/api/cron/outbox-relay/outboxRelay.behavior.test.ts` (156줄)
  - `src/app/api/cron/outbox-relay/outboxRelay.behavior2.test.ts` (137줄)

---

## 2. 경우별 검증 결과 표

| 구분 | 검증 항목 | 대상 모듈 | 동작 및 결과 | 판정 |
|---|---|---|---|---|
| 1. 권한·인증 | cron 비밀값 및 사용자 인증 | syncExecutor / outboxRelay | 분기 없음 (호출부 route.ts에서 인증 완료 후 내부 함수로 진입) | 확인 |
| 2. 입력 검증 | actionType 유효성 및 docId 누락 | syncExecutor.ts | 유효하지 않은 actionType 또는 docId 누락 시 Error 반환, 쓰기 0회 | PASS |
| 2. 입력 검증 | 빈 페이로드 처리 | outboxPostgresRelay.ts | empty payload 감지 시 System_DLQ 저장, 비즈니스 문서 쓰기 0회 | PASS |
| 3. 정상 경로 | CREATE / UPDATE / SET / DELETE | syncExecutor.ts | 기대 컬렉션 반영, 메타데이터 주입, 감사로그 기록, 락 COMPLETED 갱신 | PASS |
| 3. 정상 경로 | 4대 이벤트 타입 디스패치 | outboxPostgresRelay.ts | Items/SalesOrders/EdiAsnLogs merge set, ProcessedOutboxEvents 기록, DB processed=true | PASS |
| 3. 정상 경로 | 가예약 해제 / 지원서 파기 | outboxFirestoreRelay.ts | 30분 경과 가예약 해제, 3년 경과 지원서 파기 및 AccessLogs 보존, bulkWriter 커밋 | PASS |
| 4. 중복 (온라인) | 5분 이내 동일 멱등키 재호출 | syncExecutor.ts | Already processed 에러 throw 및 쓰기 0회 / 5분 경과 TTL 만료 시 재처리 허용 | PASS |
| 4. 중복 (오프라인) | COMPLETED 키 재전송 | syncExecutor.ts | 5분 TTL 체크 없이 재실행되어 중복 쓰기 발생 | [결함 후보] |
| 4. 중복 (아웃박스) | 중복 outbox_id 재수신 | outboxPostgresRelay.ts | ProcessedOutboxEvents 확인 후 비즈니스 쓰기 0회 건너뜀, DB processed=true 마킹 | PASS |
| 5. 부분 실패 | 트랜잭션 내부 실패 원자성 | syncExecutor.ts | 문서 get/update 실패 시 에러 전파 및 COMPLETED 락 갱신 미수행 | PASS |
| 5. 부분 실패 | 실패 이벤트 DB 마킹 | outboxPostgresRelay.ts | 에러 발생 건도 dispatchedIds에 포함되어 processed=true로 마킹(재시도 불가) | [결함 후보] |
| 5. 부분 실패 | 비정상 JSON payload DLQ 저장 | outboxPostgresRelay.ts | DLQ catch 블록에서 JSON.parse 재호출로 인해 DLQ 저장마저 실패 | [결함 후보] |
| 5. 부분 실패 | bulkWriter 재시도 한도 | outboxFirestoreRelay.ts | onWriteError에서 5회 미만 true(재시도), 5회 이상 false(영구실패) | PASS |
| 6. 외부 저장소 실패 | DLQ Firestore 저장 에러 시 | outboxPostgresRelay.ts | DLQ 저장마저 실패 시 dispatchedIds에 포함되지 않아 processed=true 방지 | PASS |

---

## 3. [결함 후보] 목록 (소스 무수정 보고)

1. **`src/app/api/sync/universal/syncExecutor.ts:54, 90, 112, 138` (Firestore 트랜잭션 Read-After-Write 제약 위반)**
   - **설명**: line 54에서 `transaction.set(idempotencyRef, ...)` 쓰기 작업을 먼저 수행한 뒤, line 90(UPDATE), line 112(SET), line 138(DELETE)에서 `await transaction.get(targetRef)` 읽기 작업을 수행함. 실제 엄격한 Firestore SDK 트랜잭션 환경에서는 "Firestore transactions require all reads to be executed before all writes" 런타임 에러를 발생시킬 위험이 있음.
   - **재현 입력**: `actionType: 'UPDATE' | 'SET' | 'DELETE'`, 정상 세션 파라미터.

2. **`src/app/api/sync/universal/syncExecutor.ts:45-50` (오프라인 동기화 큐 중복 쓰기 바이패스 결함)**
   - **설명**: `isOfflineSync: true`인 경우 `ikeyDoc.data()?.status === 'PROCESSING'`인 상황만 충돌 에러로 방어하고, 이미 `status === 'COMPLETED'`로 완료된 요청에 대해서는 온라인과 달리 5분 TTL 점검 없이 통과함. 네트워크 재연결 시 동일 오프라인 큐가 재전송되면 데이터가 멱등하게 스킵되지 않고 중복 덮어쓰기가 실행됨.
   - **재현 입력**: `isOfflineSync: true`, 이미 `status: 'COMPLETED'` 상태인 동일 `Idempotency-Key` 재전송.

3. **`src/app/api/cron/outbox-relay/outboxPostgresRelay.ts:83-100` (실패한 이벤트의 재시도 누락 및 영구 완료 마킹)**
   - **설명**: 이벤트 디스패치 중 에러 발생 시 `System_DLQ`에 기록한 뒤 `dispatchedIds.push(event.outbox_id)`를 실행함. 이로 인해 line 113에서 `UPDATE OutboundTransactions SET processed = true`가 실행되어 임시 장애로 실패한 이벤트가 다시 릴레이되지 못하고 영구적으로 완료 처리됨.
   - **재현 입력**: payload 필드 누락 또는 Firestore 일시 장애 발생 이벤트.

4. **`src/app/api/cron/outbox-relay/outboxPostgresRelay.ts:91` (잘못된 JSON payload 시 DLQ 저장 실패 버그)**
   - **설명**: line 42에서 `JSON.parse(event.payload)` 실패로 catch 블록에 진입했음에도 불구하고, line 91의 `System_DLQ.add` 페이로드 생성부에서 또 다시 `JSON.parse(event.payload)`를 시도함. 이로 인해 DLQ 저장 블록 내에서 2차 SyntaxError가 발생하여 `System_DLQ`에 알림이 저장되지 않고 소실됨.
   - **재현 입력**: `payload: 'INVALID_JSON{'` 문자열을 가진 아웃박스 레코드.

5. **`src/app/api/cron/outbox-relay/outboxFirestoreRelay.ts:38-41` (TransactionalOutbox 실제 발행 로직 부재)**
   - **설명**: `collectionGroup("TransactionalOutbox")`에서 `status === "PENDING"`인 문서를 조회한 후 외부 브로커/메시지 큐로의 디스패치 과정 없이 `status: "PROCESSED"`로 즉시 업데이트만 수행함.
   - **재현 입력**: `status: 'PENDING'` 상태인 TransactionalOutbox 문서.

---

## 4. 줄 커버리지 실측 결과

| 소스 파일 경로 | 전체 라인 수 | Statements | Branches | Functions | Lines (줄 커버리지) | 목표 달성 여부 |
|---|---|---|---|---|---|---|
| `src/app/api/sync/universal/syncExecutor.ts` | 41줄 | 100% (41/41) | 84.37% (54/64) | 100% (2/2) | **100% (41/41)** | **달성 (목표 60% 이상)** |
| `src/app/api/cron/outbox-relay/outboxPostgresRelay.ts` | 42줄 | 100% (43/43) | 91.17% (31/34) | 100% (1/1) | **100% (42/42)** | **달성 (목표 60% 이상)** |
| `src/app/api/cron/outbox-relay/outboxFirestoreRelay.ts` | 33줄 | 100% (33/33) | 100% (8/8) | 100% (2/2) | **100% (33/33)** | **달성 (목표 60% 이상)** |

---

## 5. Verify 실제 실행 결과 (끝 10줄)

실행 명령:
`cmd /c "npx tsc --noEmit -p . && npx vitest run src/app/api/sync/universal/syncExecutor.behavior.test.ts src/app/api/sync/universal/syncExecutor.behavior2.test.ts src/app/api/cron/outbox-relay/outboxRelay.behavior.test.ts src/app/api/cron/outbox-relay/outboxRelay.behavior2.test.ts && node scripts/harness/line-guard.mjs"`

```
 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-el2


 Test Files  4 passed (4)
      Tests  23 passed (23)
   Start at  07:31:04
   Duration  332ms (transform 185ms, setup 0ms, import 327ms, tests 39ms, environment 0ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```
Exit code: 0
