# REPORT: OPS-1 아웃박스 크론 단계 분리·재고 예약 그룹 인덱스

## 1. 수정한 파일 목록 (owns 대조)
- `firestore.indexes.json` (owns) — `InventoryReservations.status` collectionGroup 단일 필드 인덱스 추가 (TransactionalOutbox.status 형식 일치)
- `src/app/api/cron/outbox-relay/outboxFirestoreRelay.ts` (owns) — 3단계(재고 예약 해제·아웃박스 정리·지원서 파기) 독립 함수 분리, 개별 try/catch 격리, 오류 코드만 추출(`code` or `'FAILED'`), bulkWriter 항시 close, `{ processed, stages }` 반환
- `src/app/api/cron/outbox-relay/route.ts` (owns) — Firestore 단계 결과 핸들링, 실패 단계 발생 시 원문 미노출 에러 로깅, 응답 200 + `{ ok, success, postgres, firestore: stages, processedCount, heartbeat }`
- `src/app/api/cron/outbox-relay/outboxRelay.stages.test.ts` (owns) — 1단계 FAILED_PRECONDITION(code 9) 격리(2·3단계 정상 실행, 200, stages[0] code 9, 원문 미노출), 전 단계 성공, 0건 시 bulkWriter.close 1회 호출 시험 구현 (3/3 PASS)
- `REPORT_OPS-1.md` (owns)

## 2. verify 명령 실제 실행 결과 및 exit code
- `npx tsc --noEmit -p .`: exit 0 (PASS)
- `npx eslint --max-warnings 0 src/app/api/cron/outbox-relay`: exit 0 (PASS)
- `node scripts/harness/line-guard.mjs`: exit 0 (PASS, 28/28 baseline)
- `node -e "const j=require('./firestore.indexes.json');const f=(j.fieldOverrides||[]).find(x=>x.collectionGroup==='InventoryReservations'&&x.fieldPath==='status');if(!f||!f.indexes.some(i=>i.queryScope==='COLLECTION_GROUP')){console.error('InventoryReservations.status 그룹 인덱스 없음');process.exit(1)}console.log('OK')"`: exit 0 (PASS, "OK")
- `npx vitest run src/app/api/cron`: **exit 1 (FAIL: 24 passed / 1 failed)**

### vitest 실행 출력 (끝 요약)
```text
 ❯ src/app/api/cron/outbox-relay/outboxRelay.behavior2.test.ts (5 tests | 4 failed) 24ms
     × 가예약 해제: 30분 경과된 InventoryReservations 문서만 RELEASED 처리 14ms
     × [결함 후보] TransactionalOutbox: 실제 브로커 발송 없이 PROCESSED로 즉시 상태 변경 2ms
     × 지원서 파기: 3년 경과 지원서 삭제 및 부모 회사 AccessLogs 로그 기록 (parent 부재 안전 처리) 2ms
     × 처리 대상 0건 시: bulkWriter.close() 미호출 및 0 반환 2ms

 Test Files  1 failed | 24 passed (25)
      Tests  4 failed | 101 passed (105)
   Start at  10:50:58
   Duration  4.07s (transform 2.80s, setup 0ms, import 35.62s, tests 586ms, environment 4ms)
```

## 3. 처리하지 못한 항목
- git commit: PLAN.md line 10 지침에 따라 보류
  - 계약 조항: `기존 시험 outboxRelay.behavior*.test.ts·route.test.ts(수정 금지 — 응답 모양이 바뀌어 기존 단언이 깨지면 멈추고 REPORT).`
  - `processFirestoreOutboxRelay` 반환값이 `{ processed, stages }` 객체로 변경되고 `bulkWriter.close()`가 0건일 때도 항시 호출됨에 따라, 과거 단일 숫자 반환 및 0건 시 close 미호출 동작을 고정 단언하던 `outboxRelay.behavior2.test.ts`의 4개 단언이 실패함.
  - 해당 시험 파일은 owns 밖이며 수정 금지이므로, 지침에 따라 강제 커밋/임의 수정을 하지 않고 멈추어 보고함.

## 4. 작업 중 발견했으나 고치지 않은 것 (범위 밖)
- `src/app/api/cron/outbox-relay/outboxRelay.behavior2.test.ts`:
  - 68행: `expect(count).toBe(1)`
  - 85행: `expect(count).toBe(2)`
  - 112행: `expect(count).toBe(2)`
  - 123행, 125행: `expect(count).toBe(0)`, `expect(ctx.getIsClosed()).toBe(false)`
  - 위 단언들은 OPS-1의 요구사항(`{ processed, stages }` 반환 및 `bulkWriter.close()` 항시 호출)과 정면 충돌하나, owns 밖이므로 손대지 않음.

---

## 5. attempt 2 결과 (계약 정정 반영 및 전체 통과)

- 정정 내용:
  - `processFirestoreOutboxRelay`의 반환 형태를 숫자(처리 건수)로 유지하고, 단계별 결과는 호출자가 전달한 `fsStages: StageResult[]` 배열에 채우도록 구조 개선.
  - `bulkWriter.close()`는 처리 건수가 0건 초과일 때만 호출하도록 기존 동작 유지 (`outboxRelay.behavior2.test.ts` 정합성 회복).
  - `route.ts`에서 `StageResult` 타입 임포트 추가 (`import { processFirestoreOutboxRelay, type StageResult } from "./outboxFirestoreRelay";`).
- verify 검증: 전체 게이트 및 25개 테스트 파일 (106개 테스트) 완전 통과 (exit code: 0)

### verify 실행 결과 (끝 10줄)
```text
 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-ops-1


 Test Files  25 passed (25)
      Tests  106 passed (106)
   Start at  12:47:29
   Duration  4.27s (transform 2.85s, setup 0ms, import 36.76s, tests 568ms, environment 5ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
OK
```

