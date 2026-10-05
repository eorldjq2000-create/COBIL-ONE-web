# PROGRESS_FIXSYNC — 동기화·아웃박스 데이터 무결성 결함 정정 결과

## 1. 개요
- 작업 목적: FIX-SYNC — COVSYNC(eaaece6b) 동작 테스트에서 발견된 데이터 무결성 기술 결함 4건 정정
- 대상 파일:
  - `src/app/api/sync/universal/syncExecutor.ts`
  - `src/app/api/sync/universal/syncExecutor.behavior.test.ts`
  - `src/app/api/sync/universal/syncExecutor.behavior2.test.ts`
  - `src/app/api/cron/outbox-relay/outboxPostgresRelay.ts`
  - `src/app/api/cron/outbox-relay/outboxRelay.behavior.test.ts`
  - `src/app/api/cron/outbox-relay/outboxRelay.behavior2.test.ts`

---

## 2. 결함별 전후 비교

| 결함 | 대상 파일 및 위치 | 수정 전 (Before) | 수정 후 (After) |
|---|---|---|---|
| 1. Read-After-Write | `syncExecutor.ts:54, 90, 112, 138` | line 54에서 락 `set` 쓰기 후 대상 문서 `get` 읽기를 호출하여 실제 SDK 트랜잭션 런타임 에러 위험 | 멱등키 및 대상 문서의 모든 `transaction.get`을 선행 완료한 후, 락 `set` 및 대상 문서 쓰기/감사로그를 후속 수행하도록 순서 재정렬. 엄격한 트랜잭션 목(쓰기 후 get 시 에러 발생) 통과 |
| 2. 오프라인 중복 쓰기 | `syncExecutor.ts:45-50` | `isOfflineSync: true`인 경우 `status === 'COMPLETED'` 상태여도 5분 TTL 체크 없이 통과되어 대상 문서 중복 덮어쓰기 발생 | `isOfflineSync: true` 시 `status === 'COMPLETED'`이면 대상 쓰기 없이 `{ success: true, duplicate: true, id }`를 즉시 반환(대상 쓰기 0회) |
| 3. 일시 오류 이벤트 유실 | `outboxPostgresRelay.ts:83-100` | 디스패치 실패 시 `System_DLQ`에 추가 후 무조건 `dispatchedIds.push`되어 `UPDATE OutboundTransactions SET processed = true`가 실행되어 재시도 불가 유실 | 일시 오류(Firestore 쓰기 실패, 빈 페이로드 등)는 `dispatchedIds`에 포함하지 않아 `processed = false` 유지(다음 주기 재시도 보장). 영구 불량인 JSON 파싱 에러만 종결 처리 |
| 4. JSON 파싱 실패 시 DLQ 실패 및 중복 | `outboxPostgresRelay.ts:91` | catch 블록에서 `JSON.parse` 재호출로 2차 SyntaxError 발생해 DLQ 저장 실패. 또한 `.add()` 호출로 재시도마다 새 DLQ 문서 누적 | catch 블록에서 원본 문자열 `raw_payload: String(event.payload)` 직접 보존. DLQ 문서 ID를 `.doc(String(event.outbox_id))`로 고정하고 `.set(..., { merge: true })` 및 `attempts: FieldValue.increment(1)`로 재시도 시 중복 없이 단일 문서 갱신 |
| 5. 범위 밖 (설계 확인 필요) | `outboxFirestoreRelay.ts` | `TransactionalOutbox` 실제 외부 브로커 발송 없이 `status: PROCESSED` 갱신 | 외부 메시지 큐/브로커 스펙 확정 필요로 이번 스코프 제외 (보고만) |

---

## 3. 뒤집은 테스트 이름

### `src/app/api/sync/universal/syncExecutor.behavior2.test.ts`
- `[결함 후보] 오프라인 바이패스: status === COMPLETED 여도 5분 TTL 점검 없이 재실행되어 중복 쓰기 발생`
  → `오프라인 재전송: status === COMPLETED 면 대상 쓰기 없이 duplicate 결과 반환`
- `[결함 후보] Firestore 트랜잭션 순서: UPDATE 실행 시 락 쓰기(set) 후 대상 문서 읽기(get) 발생 (Read-After-Write)`
  → `Firestore 트랜잭션 순서: UPDATE/SET/DELETE 실행 시 모든 읽기(get) 후 쓰기(set/update) 순서 준수`

### `src/app/api/cron/outbox-relay/outboxRelay.behavior.test.ts`
- `부분 실패 및 [결함 후보]: payload 누락 시 System_DLQ에 기록되나 dispatchedIds에 포함되어 processed=true로 갱신됨`
  → `일시 오류 이벤트: processed 목록에 미포함(재시도 보장) 및 DLQ attempts 증가`
- `[결함 후보] 잘못된 JSON payload 시 DLQ add 블록의 JSON.parse 재실행으로 DLQ 저장마저 실패하고 dispatchedIds 누락됨`
  → `잘못된 JSON 이벤트: DLQ 기록 성공(raw_payload 보존) 및 영구 불량 종결(processed 표시)`
- 신규 보강: `동일 이벤트 연속 실패: DLQ 문서 1개 유지 및 attempts 2로 증가 (중복 방지)`

---

## 4. Verify 실제 실행 결과 (끝 10줄)

실행 명령:
`cmd /c "npx tsc --noEmit -p . && npx vitest run src/app/api/sync src/app/api/cron/outbox-relay && node scripts/harness/line-guard.mjs && npx eslint --max-warnings 0 src/app/api/sync/universal/syncExecutor.ts src/app/api/cron/outbox-relay/outboxPostgresRelay.ts"`

```
 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-el2


 Test Files  6 passed (6)
      Tests  39 passed (39)
   Start at  07:39:32
   Duration  1.07s (transform 321ms, setup 0ms, import 1.92s, tests 89ms, environment 1ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```
Exit code: 0
