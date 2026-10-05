# PROGRESS_FIXSYNC2 — 아웃박스 영구 불량 종결·DLQ 호환·멱등 키 UUID (Attempt 2 완료)

## 1. 개요
- 작업 목적: FIX-SYNC2 — FIX-SYNC(7d44eab9) 적대 검수 결함 정정 (아웃박스 영구 불량 종결·DLQ 호환·멱등 키 UUID)
- 대상 파일 (`owns` 대조):
  - `src/app/api/cron/outbox-relay/outboxPostgresRelay.ts` (수정)
  - `src/app/api/cron/outbox-relay/outboxRelay.behavior3.test.ts` (신규)
  - `src/app/api/cron/outbox-relay/outboxRelay.behavior.test.ts` (4절 외과적 수정)
  - `src/hooks/offline-sync/processEnqueue.ts` (수정)
  - `src/hooks/useOfflineDispatcher.ts` (수정)
  - `PROGRESS_FIXSYNC2.md` (수정)

---

## 2. 결함별 전후 비교

| 결함 | 대상 파일 및 위치 | 수정 전 (Before) | 수정 후 (After) |
|---|---|---|---|
| 1. 빈 payload 무한 재시도 기아 | `outboxPostgresRelay.ts:31, 99-140` | `!event.payload` 시 `isJsonParseError = false`로 분류되어 `dispatchedIds`에 미포함. 매 주기 재시도되며 `ORDER BY created_at LIMIT 50` 상위 점유로 정상 이벤트 굶주림(기아) 유발 | `isPermanentError = true` 설정 및 `isPermanentError \|\| nextAttempts >= MAX_DLQ_ATTEMPTS (5)` 충족 시 `dispatchedIds.push`하여 `processed = true` 종결 처리 |
| 2. DLQ 필드 비호환 & 원문 손상 | `outboxPostgresRelay.ts:101-137` | DLQ 필드에 `error_reason` 부재(`last_error`만 기록), `raw_payload`가 객체일 때 `String(event.payload)`로 "[object Object]" 저장, 재시도마다 `created_at` 덮어씀 | `error_reason: lastError`를 `last_error`와 동일 값으로 병기, `raw_payload`를 `JSON.stringify` 보존, 최초 1회만 `created_at` 기록(`prev.exists` 분기), `permanent` 필드 추가 |
| 3. 오프라인 멱등 키 충돌 위험 | `processEnqueue.ts:66`, `useOfflineDispatcher.ts:127` | `Math.random().toString(36).substring(2, 9)` (7자리 문자열)로 충돌 시 기존 COMPLETED 키에 걸려 침묵 유실 위험 | 표준 `crypto.randomUUID()`로 대체하여 전역 유일 멱등키 보장 |

---

## 3. 테스트 목록

### (1) 신규 테스트 5건 (`outboxRelay.behavior3.test.ts`)
1. `1. payload null 이벤트: DLQ 1회 기록, permanent: true, processed UPDATE id 목록에 포함` (PASS)
2. `2. 일시 오류(아이템 set throw) 1회: processed 목록 미포함, error_reason === last_error, created_at 존재` (PASS)
3. `3. DLQ attempts 4에서 실패(5회째): processed 포함, permanent: true, set 인자에 created_at 키 없음` (PASS)
4. `4. payload 객체 { a: 1 } 처리 중 오류: raw_payload === '{"a":1}'` (PASS)
5. `5. 정상 이벤트 + 영구 불량 이벤트 같은 배치: 둘 다 processed 목록 포함(정상 이벤트 기아 방지)` (PASS)

### (2) 기존 테스트 정합성 수정 1건 (`outboxRelay.behavior.test.ts`)
1. `일시 오류 이벤트: processed 목록에 미포함(재시도 보장) 및 DLQ attempts 증가` (PASS - Firestore item set throw 시뮬레이션으로 수정)

---

## 4. Verify 실행 결과 (Exit code: 0)

명령어:
`npx tsc --noEmit -p . && npx vitest run src/app/api/sync src/app/api/cron/outbox-relay src/hooks && node scripts/harness/line-guard.mjs && npx eslint --max-warnings 0 src/app/api/cron/outbox-relay/outboxPostgresRelay.ts src/app/api/cron/outbox-relay/outboxRelay.behavior3.test.ts src/hooks/offline-sync/processEnqueue.ts src/hooks/useOfflineDispatcher.ts`

실행 출력 끝 10줄:
```
 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-el2


 Test Files  28 passed (28)
      Tests  143 passed (143)
   Start at  08:09:31
   Duration  2.27s (transform 4.23s, setup 0ms, import 13.86s, tests 404ms, environment 4ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```
