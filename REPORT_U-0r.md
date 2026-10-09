# REPORT_U-0r: 택배 멱등 키·멱등 로그·비용 보호 속도 제한

## 1. 개요 및 구현 요약
- **목적**: U-0r 택배 공용 조각 U-0의 남은 부분 구현
  1. `src/lib/logistics/idempotencyKey.ts`:
     - `parseIdempotencyKey(raw)`: trim 뒤 `^[A-Za-z0-9_-]{16,64}$` 검증, 미통과 시 `{ok:false, code:'INVALID_IDEMPOTENCY_KEY'}`
     - `opKey(cc, operation, key)`: sha256(`cc + "\0" + operation + "\0" + key`) 앞 32자 hex
     - `ParcelOperation`: `'contract_save' | 'parcel_issue' | 'parcel_cancel'`
     - `vendorOrderNo(opKey, boxSeq)`: `"C" + opKey.slice(0, 24) + boxSeq(2자리)` (27자 영숫자, boxSeq 1~99 밖 예외)
     - `issueId(opKey, boxSeq)`: `{opKey}_{boxSeq}`
     - `idempotencyLogId(operation, opKey)`: `{operation}_{opKey}`
  2. `src/lib/logistics/parcelIdempotencyLog.ts`:
     - `readParcelIdemLog(tx, db, cc, operation, opKey)`: `Companies/{cc}/System_Idempotency_Logs/{operation}_{opKey}` 트랜잭션 읽기
     - `judgeParcelIdemLog(existing, {operation, requestHash})`: `NEW` | `REPLAY` | 409 `IDEMPOTENCY_KEY_REUSED` | 409 `IDEMPOTENCY_SCHEMA_MISMATCH`
     - `buildParcelIdemLog({operation, requestHash, response, issueIds?, state, nowMs})`: `schema:'parcel_v1'`, `expires_at: nowMs + 180일`, `created_at: nowMs`, `operation`, `request_hash`, `issue_ids`, `state`, `response`
  3. `src/lib/logistics/parcelRateLimit.ts`:
     - D23 상수 표 `PARCEL_LIMITS` 완비 (발행 20/600s & 200/3600s, 계약 20/3600s, 승인확인 6/600s, 결과확인 30/600s, 지금조회 30/600s & 300/3600s, 업체호출 1000/86400s)
     - `checkParcelRequestLimit(kind, {cc, uid})`: 사용자·회사 키 `checkRateLimit` 검사, 초과 시 `{ok:false, code:'RATE_LIMITED', retryAfterSec}`
     - `checkParcelLimit({cc})`: 업체 호출 직전 1건마다 회사 공용 키 `parcel:vendor:{cc}` 1 소비
     - 업체 429 5분 백오프: `markVendorBackoff`, `isVendorBackedOff`, `ponytail:` 주석 탑재

## 2. 필수 조건 검증 결과
- **필수 조건 1**: 멱등 로그 문서 ID 접두어 3종(`parcel_issue_{h}`, `parcel_cancel_{h}`, `contract_save_{h}`) 및 `schema:'parcel_v1'`, `expires_at` 기록 확인. `operation` 다름, `schema` 다름, `schema` 누락 시 409 `IDEMPOTENCY_SCHEMA_MISMATCH` 및 트랜잭션 쓰기 0 검증 완료.
- **필수 조건 2**: `checkParcelLimit` 10박스 발행 시 회사 공용 키 10회 소비 확인, 1,001번째 호출 시 `RATE_LIMITED` 단언 완료.
- **§11-16 / §11-20**: 모든 변형 입력 거부, 키/회사/작업별 네임스페이스 격리, 백오프 5분 경계(±1초) 검증 완료.

## 3. 수정 및 생성 파일 목록 (owns 대조)
- `src/lib/logistics/idempotencyKey.ts` (신규, 41줄)
- `src/lib/logistics/idempotencyKey.test.ts` (신규, 99줄)
- `src/lib/logistics/parcelIdempotencyLog.ts` (신규, 87줄)
- `src/lib/logistics/parcelIdempotencyLog.test.ts` (신규, 175줄)
- `src/lib/logistics/parcelRateLimit.ts` (신규, 103줄)
- `src/lib/logistics/parcelRateLimit.test.ts` (신규, 153줄)
- `REPORT_U-0r.md` (신규)

## 4. verify 실행 결과
- **Exit Code**: 0

### Verify 출력 끝 10줄
```text
[Error Leak Guard] 에러 원문 노출 매치 건수: 94 (기준선: 94)
[Error Leak Guard] PASS: 에러 원문 노출 래칫 기준선 검사를 통과했습니다.

 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-u-0r


 Test Files  29 passed (29)
      Tests  254 passed (254)
   Start at  04:43:49
   Duration  1.85s (transform 3.08s, setup 0ms, import 7.90s, tests 338ms, environment 6ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```
