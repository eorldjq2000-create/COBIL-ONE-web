# REPORT_SEC-1a

## 1. 필수 조건 ① 충족 근거
- **위치**: `src/lib/dispatch/driverCookies.ts:24-34` (`signPreCookie`)
  - `nonce`: `crypto.randomBytes(16).toString('base64url')`
  - `exp`: `Math.floor(nowMs / 1000) + 600`
  - `sig`: `crypto.createHmac('sha256', secret).update('pre:' + linkId + ':' + nonce + ':' + exp + ':' + preEpoch).digest('base64url')`
  - 반환: `${linkId}.${nonce}.${exp}.${sig}`
- **위치**: `src/lib/dispatch/driverCookies.ts:42-83` (`verifyPreCookie`)
  - 형식 검증: 4개 파트 split 검사
  - `linkId` 일치: `cookieLinkId === link.id`
  - `exp > now`: `expSec > Math.floor(nowMs / 1000)` (1초 초과 시 즉시 거부)
  - 서명 검증: `crypto.timingSafeEqual`, 버퍼 길이 불일치 시 예외 없이 false
  - `link.token_consumed_at == null` 확인: 소모 시 false
- **칸 정보 DB 저장 함수 0개**: 순수 쿠키 서명 및 검증 로직만 구현

## 2. 항목별 결과
- `driverLinkToken.ts` / `.test.ts`: 토큰 생성(`drv_{linkId 16hex}_{secret 43base64url}`), 정규식 파싱(형식 깨진 토큰 5종 null), sha256 해시, 상수시간 비교 — PASS
- `driverLinkExpiry.ts` / `.test.ts`: 배송일 다음 날 23:59:59.999 KST 만료, 접근 범위(`FULL`, `UNDO_ONLY`, `REWORK_ONLY`, `NONE`), 정차 완료 후 다음 상태(`REVOKED` 또는 `UNDO_ONLY`) — PASS
- `dispatchPolicy.ts`: 되돌리기 상수 (`DRIVER_REVERT_WINDOW_MS = 30*60*1000`, `ADMIN_REVERT_WINDOW_MS = 48*60*60*1000`, `DRIVER_REVERT_MAX_PER_STOP = 1`, `DRIVER_UNDO_MINUTES = 30`, `ADMIN_UNDO_HOURS = 48`) — PASS
- `driverOtp.ts` / `.test.ts`: 발송 판정(`ALLOWED`, `ALREADY_SENT`, `TOO_SOON`, `LINK_DAILY_LIMIT`, `PHONE_DAILY_LIMIT`, `LOCKED`, `OTP_SENDING`), 발송 결과(`SENT`, `FAILED`), 인증 시도 판정(`OTP_NOT_SENT`, `EXPIRED`, `CODE_INVALIDATED`, `LOCKED`, `WRONG_CODE`, 성공 시 토큰 소모 및 `pre_epoch+1`) — PASS
- `driverCookies.ts` / `.test.ts`: `signPreCookie`, `verifyPreCookie`, Set-Cookie 직렬화(`__Secure-cobil_drv`, `__Secure-cobil_drv_pre`, `Path=/driver`, `HttpOnly`, `Secure`, `SameSite=Strict`), 내부 쿠키명 충돌 0 — PASS

## 3. verify 결과 요약 및 끝 10줄
- 모든 게이트 통과 (exit code 0): kst-guard, error-leak-guard, tsc, eslint, vitest(4개 파일 44개 테스트 통과), line-guard(28/28), 순수함수 규칙(OK)

```
[kst-guard] 기준선: A=86, B=2, C=1
[kst-guard] PASS: KST 래칫 기준선 검사를 통과했습니다.
[Error Leak Guard] 에러 원문 노출 매치 건수: 94 (기준선: 94)
[Error Leak Guard] PASS: 에러 원문 노출 래칫 기준선 검사를 통과했습니다.

 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-sec-1a

 Test Files  4 passed (4)
      Tests  44 passed (44)
   Start at  20:57:24
   Duration  284ms (transform 145ms, setup 0ms, import 257ms, tests 44ms, environment 0ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
OK
```
