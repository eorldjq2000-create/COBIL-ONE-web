# REPORT_DSP-C1: 배차·운임 기사 링크 부품 및 문자 어댑터/과금 연동

## 1. 수정 파일 목록 (owns 대조)
- [x] `src/lib/sms/smsMode.ts` (35줄 <= 200줄)
- [x] `src/lib/sms/smsMode.test.ts` (46줄 <= 200줄)
- [x] `src/lib/sms/sendSms.ts` (108줄 <= 200줄)
- [x] `src/lib/sms/sendSms.test.ts` (102줄 <= 200줄)
- [x] `src/lib/sms/sendDriverSms.ts` (125줄 <= 200줄)
- [x] `src/lib/sms/sendDriverSms.test.ts` (172줄 <= 200줄)
- [x] `src/lib/dispatch/driverLinkDoc.ts` (135줄 <= 200줄)
- [x] `src/lib/dispatch/driverLinkDoc.test.ts` (141줄 <= 200줄)
- [x] `src/services/logistics/driverLinks.ts` (95줄 <= 200줄)
- [x] `src/services/logistics/driverLinks.test.ts` (148줄 <= 200줄)
- [x] `src/services/logistics/driverLinkSms.ts` (84줄 <= 200줄)
- [x] `src/services/logistics/driverLinkSms.test.ts` (144줄 <= 200줄)
- [x] `REPORT_DSP-C1.md` (본 보고서)

## 2. 필수 조건 ① 충족 근거
- **필수 조건 문장**: 회수(재발급·취소·마감)와 만료 크론은 `pre_hash` 가 아니라 `pre_epoch + 1` 을 쓴다(`pre_hash`·`pre_expires_at`·`pre_replacements` 필드는 만들지 않는다).
- **충족 근거 (파일:줄)**:
  1. `src/lib/dispatch/driverLinkDoc.ts:63`: 문서 초기 생성 시 `pre_epoch: 0` 설정.
  2. `src/lib/dispatch/driverLinkDoc.ts:115`: 회수 필드 생성 시 `pre_epoch: params.preEpoch + 1` 적용.
  3. `src/lib/dispatch/driverLinkDoc.ts:54-90`: `buildDriverLinkDoc` 반환 객체에 `pre_hash`, `pre_expires_at`, `pre_replacements` 필드 없음.
  4. `src/lib/dispatch/driverLinkDoc.test.ts:40-43`: 금지 키(`pre_hash`, `pre_expires_at`, `pre_replacements`, `token`, `secret`) 부재 자동 단언 테스트 통과.
  5. `src/services/logistics/driverLinks.ts:87-93`: `revokeDriverLinkInTx`에서 `link.data.pre_epoch`를 읽어 `preEpoch + 1`로 갱신.
  6. `src/services/logistics/driverLinks.test.ts:106,120`: 1차 회수 시 `pre_epoch: 1`, 2차 회수 시 `pre_epoch: 2` 멱등 갱신 검증 완료.

## 3. 항목별 결과
1. **smsMode (`src/lib/sms/smsMode.ts`)**:
   - `smsModeFromEnv` 구현: `SMS_PROVIDER === 'off'` -> `'off'`, `preview`/`development` -> `'mock'`, 로컬 `development`/`test` -> `'mock'`, 운영/기타 -> `'off'` (운영 환경 거짓 성공 차단).
2. **sendSms (`src/lib/sms/sendSms.ts`)**:
   - 메시지 유효성 검증(`validateSmsMessage`: 전화번호 정규식 `^01[0-9]{8,9}$`, 본문 1~2000자, unitKey 정규식).
   - `off` 시 공급자 호출 없이 즉시 `SMS_PROVIDER_OFF` 반환.
   - `mock` 공급자: 가운데 4자리 마스킹 및 본문 글자수만 로깅(본문 및 토큰 콘솔 노출 원천 차단).
   - 5000ms 타임아웃 `Promise.race` 및 finally 타이머 클린업.
3. **sendDriverSms (`src/lib/sms/sendDriverSms.ts`)**:
   - 기존 A-USG 집계(`reserveUsage`, `refundUsage`, `writeUsageExtras`, feature: `sms_driver`) 100% 재사용 (신규 문서 생성 및 하드코딩 상수 없음).
   - 발송 실패 시 `refundUsage`로 코인 복원 및 `writeUsageExtras`로 `failed: 1` 기록.
   - 코인 부족 시 402 `INSUFFICIENT_COINS`, 중복 키 409 `DUPLICATE_KEY` 처리.
4. **driverLinkDoc (`src/lib/dispatch/driverLinkDoc.ts`)**:
   - 순수 함수 구성 (`process.env`, `Date.now()`, Firestore 일체 배제).
   - 베이스 URL 정제, 링크 URL 조립 (`/driver/enter#t={token}`).
   - SMS 본문 조립 (줄바꿈/탭 공백화, 20자 절삭, 빈 이름 예외).
   - SEC-1a 코드 기준 34개 필드 정확 생성 및 회수 11개 필드(`pre_epoch + 1`).
   - 일일 재발급 쿼터(`reissueQuota`) 10회 제한 및 KST 자정 리셋 판정.
5. **driverLinks (`src/services/logistics/driverLinks.ts`)**:
   - 트랜잭션 조각: `createDriverLinkInTx`(쓰기 전용, 토큰 해시 저장 및 평문 토큰 미저장), `readDriverLinkInTx`(읽기 전용, 500 `LINK_MISSING`), `revokeDriverLinkInTx`(쓰기 전용, 멱등 갱신).
   - 엄격 트랜잭션 읽기 -> 쓰기 순서 강제 검증 통과.
6. **driverLinkSms (`src/services/logistics/driverLinkSms.ts`)**:
   - 회사 문서 조회 및 회사명 폴백(`company_name` 비어있으면 `cc` 사용).
   - `sendDriverSms` 호출 연동 (idempotencyKey: `link_{linkId}`).
   - 발송 실패 시 배차표의 현재 링크(`driver_link_id === linkId`)에만 `sms_failed_at` 원자적 기록.

## 4. verify 실제 출력 및 종료 코드
- **종료 코드**: `exit 0`
- **검증 명령**:
```bash
node scripts/harness/error-leak-guard.mjs && node scripts/harness/kst-guard.mjs && npx tsc --noEmit -p . && npx eslint --max-warnings 0 src/lib/sms/smsMode.ts src/lib/sms/sendSms.ts src/lib/sms/sendDriverSms.ts src/lib/dispatch/driverLinkDoc.ts src/services/logistics/driverLinks.ts src/services/logistics/driverLinkSms.ts && npx vitest run src/lib/sms src/lib/dispatch src/services/logistics src/services/usage && node scripts/harness/line-guard.mjs && ! grep -nE "typeof [^ ]+ === 'function'|console\.[a-z]+\([^)]*(body|token)" src/lib/sms/smsMode.ts src/lib/sms/sendSms.ts src/lib/sms/sendDriverSms.ts src/lib/dispatch/driverLinkDoc.ts src/services/logistics/driverLinks.ts src/services/logistics/driverLinkSms.ts && test "$(git diff -U0 HEAD -- '*.test.ts' | grep -cE '^-.*expect\(')" = 0
```
- **실제 출력 (끝 10줄)**:
```text
 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-dsp-c1


 Test Files  44 passed (44)
      Tests  327 passed (327)
   Start at  14:22:11
   Duration  5.08s (transform 6.92s, setup 0ms, import 26.43s, tests 980ms, environment 8ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```

## 5. 처리하지 못한 항목
- 없음 (계획서의 모든 요구사항 100% 완료)

## 6. 범위 밖이라 안 고친 발견 사항
- 없음 (owns 파일 13개 범위 내 엄격 준수)
