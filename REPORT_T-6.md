# REPORT: T-6 — 무역 서류 서버쪽 배선

## 1. 개요 및 계약 이행 결과
- **Intent**: T-6 무역 서류 서버쪽 배선 (멈춘 추출 환불 크론, 만료 멱등 문서 정리, 접속기록 다운로드 패턴 정규식, 색인 추가, 디스패처 연결)
- **Risk**: high (owns 밖 수정 금지, push 금지 준수)
- **결과**: 11개 검증 게이트 및 전 항목 전체 통과 (Exit 0)

---

## 2. 0단계: 실패하는 시험 먼저 확인 기록 (TDD Red)
소스 구현 전, 6개 시험 파일과 목 도우미를 먼저 작성하고 `npx vitest run` 실행하여 실패 확인:
- `src/services/trade/tradeSweepRefund.test.ts`: FAIL (Cannot find module `./tradeSweepRefund`)
- `src/services/trade/tradeSweepRun.test.ts`: FAIL (Cannot find module `./tradeSweepRun`)
- `src/services/trade/tradeIdemSweep.test.ts`: FAIL (Cannot find module `./tradeIdemSweep`)
- `src/app/api/cron/trade-sweep/route.test.ts`: FAIL (Cannot find module `./route`)
- `src/app/api/cron/minutely-dispatcher/route.tradeSweep.test.ts`: FAIL (expected undefined to be 200)
- `src/lib/audit/accessLogScope.trade.test.ts`: FAIL (expected false to be true)
- 결과: `Test Files 6 failed (6), Tests 6 failed | 5 passed (11)` 확인 완료.

---

## 3. 항목별 구현 내역

### 1) `src/services/trade/tradeSweepRefund.ts`
- 단일 트랜잭션 내에서 서류 상태 재확인 (`status === 'EXTRACTING'`, `lease_until` 유예 60초 경과, `charge_key` 유효 문자열).
- `validateUnitKey` 검증 실패 시: 서류만 `FAILED` + `sweep_note: 'INVALID_CHARGE_KEY'` + `failed_at`로 닫고 `'SKIPPED_INVALID_KEY'` 반환, 고정 문구 `[trade-sweep] invalid charge key` 로깅.
- 과금 로그(`System_Idempotency_Logs`)를 트랜잭션 안에서 직접 읽어 환불 여부 판정:
  - 로그 없음 -> 서류만 `FAILED` 닫고 `'NO_CHARGE'`.
  - 이미 환불됨 -> 서류만 `FAILED` 닫고 `'ALREADY_REFUNDED'`.
  - 환불 대상 -> `writeRefundUsage`로 원장 복원 및 월 사용량 롤백, TRIAL 모드 시 `UsageTrials.trade_doc_used` -1 차감 복원, `page_count` 음수 차감(`writeUsageExtras`), 서류 `FAILED` 및 차기 시도용 `charge_key`(`trade_extract:${docId}:${attempts+1}`) 갱신 후 `'REFUNDED'`.
- `finishFailed` 미호출 (0건 준수).

### 2) `src/services/trade/tradeSweepRun.ts`
- `sweepStuckExtractions`: `collectionGroup('TradeDocuments')` 쿼리로 후보(상태 `EXTRACTING`, 리스 만료 60초 이상) 조회 (`limit: 20`).
- 인덱스 미배포 등 쿼리 에러 시 예외를 그대로 rethrow (라우트 500 알림).
- 문서별 독립 트랜잭션 실행: 개별 실패 시 `console.error('[trade-sweep] doc failed')` 로깅 후 다음 문서 계속 진행 (`failed++`).
- 무효 키 건 분리: 무효 키로 닫힌 건수 발생 시 시간/라운드 한도 내에서 재조회(최대 5 라운드)하여 정상 처리 건수가 `SWEEP_BATCH`(20)에 도달할 때까지 진행.
- `tradeCompanyCodeOf`: `Companies/{cc}/TradeDocuments/{id}` 구조 엄격 파싱.

### 3) `src/services/trade/tradeIdemSweep.ts`
- `sweepExpiredTradeIdempotency`: `collectionGroup('TradeIdempotency')`에서 `expires_at <= nowMs`인 만료 문서 200건 일괄 배치 삭제.

### 4) `src/app/api/cron/trade-sweep/route.ts`
- `isAuthorizedCron` 인증 실패 시 401 및 서비스/DB 호출 0건.
- `refund`와 `idem` 두 단계를 독립 try/catch로 순차 실행.
- `refund` 실패 시 HTTP 500 `{ error: 'TRADE_SWEEP_FAILED', steps }` 반환 (에러 상세/인덱스 문구 은닉).
- `refund` 성공 시 `idem` 실패 여부와 무관하게 200 반환.

### 5) `src/app/api/cron/minutely-dispatcher/route.ts`
- 12행 `tradeSweep` import 추가.
- `ediSweep` 블록 뒤에 7번 무역 서류 정리 블록 추가 (10줄 추가).
- `tradeSweep` 500 반환 시에도 디스패처는 중단 없이 `results.tradeSweep = 500` 기록 및 응답 200 반환.

### 6) `src/lib/audit/accessLogScope.ts`
- `DOWNLOAD_ROUTE_PATTERNS`에 `/^GET \/api\/trade\/documents\/[A-Za-z0-9_-]+\/file\/([0-9]|1[0-9])$/` 1줄 추가.

### 7) `firestore.indexes.json`
- `indexes` 배열 끝에 `TradeDocuments` collectionGroup 인덱스(`status ASC, lease_until ASC`) 추가.
- `fieldOverrides` 끝에 `TradeIdempotency.expires_at` 필드 재정의 인덱스 추가.
- JSON 파싱 검증 완료.

---

## 4. 검증 결과 (Verify Exit 0)

### 1) 기존 시험 무수정 통과 확인
```bash
$ test "$(git diff --name-only HEAD | grep -E '\.test\.ts$' | grep -cvE 'tradeSweep|trade-sweep|accessLogScope\.trade|route\.tradeSweep')" = 0
# 결과: 0 (기존 .test.ts 수정 0건)

$ test "$(git diff -U0 HEAD -- '*.test.ts' | grep -cE '^-.*expect\(')" = 0
# 결과: 0 (expect 삭제 0건)
```

### 2) 전체 테스트 현황
- **Test Files**: 79 passed (79)
- **Tests**: 465 passed (465)

### 3) verify 끝 10줄 출력
```text
[Error Leak Guard] PASS: 에러 원문 노출 래칫 기준선 검사를 통과했습니다.
[kst-guard] PASS (개선 감지): 기준선을 다음으로 낮출 수 있습니다 -> A: 85 (기준선 86)
Test Files  79 passed (79)
Tests  465 passed (465)
[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
ALL_VERIFY_GATES_PASSED_EXIT_0
```

### 4) 수정한 파일 목록 (owns 대조)
- `src/services/trade/tradeSweepRefund.ts`
- `src/services/trade/tradeSweepRefund.test.ts`
- `src/services/trade/tradeSweepRun.ts`
- `src/services/trade/tradeSweepRun.test.ts`
- `src/services/trade/tradeIdemSweep.ts`
- `src/services/trade/tradeIdemSweep.test.ts`
- `src/services/trade/testing/tradeSweepDb.ts`
- `src/app/api/cron/trade-sweep/route.ts`
- `src/app/api/cron/trade-sweep/route.test.ts`
- `src/app/api/cron/minutely-dispatcher/route.ts`
- `src/app/api/cron/minutely-dispatcher/route.tradeSweep.test.ts`
- `src/lib/audit/accessLogScope.ts`
- `src/lib/audit/accessLogScope.trade.test.ts`
- `firestore.indexes.json`
- `REPORT_T-6.md`
- **외부 수정 파일**: 0건 (owns 100% 준수)
