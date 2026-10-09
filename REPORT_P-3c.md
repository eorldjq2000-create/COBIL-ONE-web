# REPORT — P-3c 고객 조회 포털 보안 상태 전이 순수 함수

## 1. 수정한 파일 목록 (owns 대조)
- `src/lib/portal/codeThrottle.ts` (신규, 181줄)
- `src/lib/portal/codeThrottle.test.ts` (신규, 138줄)
- `src/lib/portal/loginBudget.ts` (신규, 192줄)
- `src/lib/portal/loginBudget.test.ts` (신규, 137줄)
- `src/lib/portal/deviceTrust.ts` (신규, 149줄)
- `src/lib/portal/deviceTrust.test.ts` (신규, 128줄)
- `src/lib/portal/emailLease.ts` (신규, 182줄)
- `src/lib/portal/emailLease.test.ts` (신규, 151줄)
- `REPORT_P-3c.md` (신규)

모든 파일이 owns 범위 안이며, 새 파일 200줄 이하 규칙을 철저히 준수했습니다.

---

## 2. 항목별 구현 및 시험 결과
1. **codeThrottle.ts**:
   - `checkCodeAttempt`, `recordCodeFailure`, `recordCodeSuccess` 구현.
   - 시도자(IP/기기) 3회 오답부터 지연 30초×2^n (최대 1시간).
   - 초대 전체 오답 20회 도달 시 15분×2^n 쉬는 시간 (최대 24시간, 초대는 REVOKED로 폐기되지 않음).
   - 지도 항목 50개 초과 시 만료/오래된 항목 정리.
   - 경계값 시험 통과 (fails 2 vs 3, until-1 vs until, fail_total 19 vs 20).

2. **loginBudget.ts**:
   - `checkLoginBudget`, `recordLoginFailure`, `recordLoginSuccess` 구현.
   - 출처(IP: 5회, net: 10회) 예산 먼저 소진 → 지연 1분×2^n (최대 60분).
   - 단일 IP는 15분 창 안에서 최대 5회, 대역은 최대 10회만 계정에 기여하므로 단일 출처가 계정을 잠글 수 없음.
   - 처음 보는 기기 분산 공격 20회 누적 시 계정 잠금 1분×2^n (최대 30분).
   - 아는 기기는 계정 잠금을 건너뜀.
   - 24시간 무잠금 경과 시 nd_lock_count 초기화.

3. **deviceTrust.ts**:
   - `isDeviceValid`, `pruneDevices`, `findValidDevice`, `rotateOrRegisterDevice`, `recordDeviceFailure`, `revokeDevice`, `revokeAllDevices`, `rotatePasswordDevice` 구현.
   - 180일 절대 만료 (회전해도 연장 없음) 및 30일 유휴 만료 검증 (엄격한 < 비교).
   - 로그인 성공 시 기기 해시 회전 및 last_used_at 갱신. 이전 해시 재사용 차단.
   - 최대 5대 보관, 6번째 등록 시 가장 오래 미사용된 기기 퇴출.
   - 기기별 5회 실패 시 해당 기기 신뢰 해제.
   - 비밀번호 변경 시 현재 기기만 회전 유지하고 타 기기 폐기, 재설정/중지/넘겨받기 시 전체 폐기.

4. **emailLease.ts**:
   - `isClaimExpired`, `countRecentUncompletedReservations`, `reserveEmailClaim`, `transitionToPendingEmail`, `confirmEmailClaimBound` 구현.
   - F9 c-1 판정표 전 분기 (RESERVED, PENDING_EMAIL, BOUND, 만료, 넘겨받기) 지원.
   - 예약 RESERVED 2분 고정 (초대당 최대 3회 예약 한도).
   - 수락 완료 시 PENDING_EMAIL 24시간 고정 (연장 불가).
   - 같은 회사 같은 이메일 7일 내 미인증 예약 3건 누적 시 EMAIL_VERIFY_LIMIT (409).
   - BOUND 전이는 confirmEmailClaimBound 확정 시에만 수행.

---

## 3. portalConstants 추가 필요 목록
기존 `src/lib/portal/portalConstants.ts` 수정을 방지하고 owns 규칙을 지키기 위해 모듈 내 상수로 정의하였으며, 후속 작업 시 `portalConstants.ts`에 추가할 상수 목록입니다:

```ts
// codeThrottle
PORTAL_THROTTLE_CONSTANTS = {
  attempterBaseDelayMs: 30_000,
  attempterMaxDelayMs: 3_600_000,
  inviteFailTotalLimit: 20,
  inviteBaseCooldownMs: 15 * 60_000,
  inviteMaxCooldownMs: 24 * 3_600_000,
  maxAttemptersMapSize: 50,
};

// loginBudget
PORTAL_LOGIN_BUDGET_CONSTANTS = {
  sourceWindowMs: 15 * 60_000,
  ipFailBudget: 5,
  netFailBudget: 10,
  sourceBaseDelayMs: 60_000,
  sourceMaxDelayMs: 3_600_000,
  ndFailLimit: 20,
  ndBaseLockMs: 60_000,
  ndMaxLockMs: 30 * 60_000,
  ndLockResetMs: 24 * 3_600_000,
  maxSourcesMapSize: 50,
};

// deviceTrust
PORTAL_DEVICE_CONSTANTS = {
  absoluteExpiryMs: 180 * 24 * 3_600_000,
  idleExpiryMs: 30 * 24 * 3_600_000,
  maxDevicesCount: 5,
  maxDeviceFailCount: 5,
};

// emailLease
PORTAL_EMAIL_LEASE_CONSTANTS = {
  companyUncompletedWindowMs: 7 * 24 * 3_600_000,
  companyUncompletedLimit: 3,
  maxHistoryLength: 10,
};
```

---

## 4. verify 실행 결과 (exit code: 0)

명령:
`npx tsc --noEmit -p . && npx eslint --max-warnings 0 src/lib/portal && npx vitest run src/lib/portal && node scripts/harness/line-guard.mjs`

실행 출력 (끝 10줄):
```
 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-p-3c

 Test Files  8 passed (8)
      Tests  59 passed (59)
   Start at  17:03:29
   Duration  1.02s (transform 396ms, setup 0ms, import 632ms, tests 724ms, environment 1ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```

---

## 5. 미처리 항목 및 발견 사항
- 처리하지 못한 항목: 없음 (계약 명시 항목 100% 완료).
- 범위 밖이라 안 고친 발견 사항:
  - `src/lib/portal/portalConstants.ts`는 owns 밖이므로 직접 수정하지 않고 "portalConstants 추가 필요"로 위와 같이 명시했습니다.
  - `scripts/harness/baseline.json` 내 기존 200줄 초과 레거시 파일들 28개 존재 (신규 파일 8개는 전부 200줄 이하 통과).
