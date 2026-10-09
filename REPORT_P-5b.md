# REPORT: P-5b 포털 내부 관리 API 구현

## 1. 수정 및 생성 파일 목록 (owns 대조)
- `src/services/portal/portalInvite.ts` (수정: `buildInviteIssue`, `writeInviteIssueInTx` 공용 내부 함수 export 추가)
- `src/services/portal/portalInviteOps.ts` (신규: `resendInvite`, `createResetLink`, `revokeInvite` 구현)
- `src/services/portal/portalInviteOps.test.ts` (신규: 단위 테스트)
- `src/services/portal/portalUserDisable.ts` (신규: `disablePortalUser` 구현)
- `src/services/portal/portalUserDisable.test.ts` (신규: 단위 테스트)
- `src/app/api/sales/portal-invites/[inviteId]/resend/route.ts` (신규: F3 재발송 라우트)
- `src/app/api/sales/portal-invites/[inviteId]/revoke/route.ts` (신규: F4 취소 라우트)
- `src/app/api/sales/portal-users/[uid]/reset-link/route.ts` (신규: F3 재설정 링크 라우트)
- `src/app/api/sales/portal-users/[uid]/disable/route.ts` (신규: F5 사용 중지 라우트)
- `src/app/api/sales/portal-settings/route.ts` (신규: F6 원장 내역 표시 스위치 라우트)
- `src/app/api/sales/portal-access-logs/route.ts` (신규: F8 접속 기록 라우트)
- `src/app/api/sales/portal-users/isolation.b.test.ts` (신규: §9-A A-2 F3~F8 격리 테스트)
- `REPORT_P-5b.md` (신규: 결과 보고서)

## 2. 라우트별 구현 결과
1. `POST /api/sales/portal-invites/[inviteId]/resend`: PENDING 초대 기존 REVOKED(RESENT) 처리 및 새 토큰·코드 발급, 만료/쉬는시간 중 허용, USED/REVOKED 409 `INVITE_NOT_PENDING`.
2. `POST /api/sales/portal-invites/[inviteId]/revoke`: 초대 취소 REVOKED(MANUAL), USED 409 `INVITE_ALREADY_USED`, 문서 보존.
3. `POST /api/sales/portal-users/[uid]/reset-link`: ACTIVE 및 PENDING_EMAIL(RESET) 계정 모두 200 허용(§11-1 P-5-1), DISABLED 409 `USE_REINVITE`, 횟수 제한 없음, 포털 계정 아님 404.
4. `POST /api/sales/portal-users/[uid]/disable`: 엄격 tx 내 PortalUsers 읽기 및 devices 읽기 → 상태 DISABLED, session_version+1, devices 전부 삭제 후 트랜잭션 종료 뒤 Auth `updateUser` + `revokeRefreshTokens` 호출. 실패 시 throw(재시도 경로: 상태는 이미 DISABLED로 포털 차단 완료, Auth 재동기화 필요 시 재호출).
5. `PUT /api/sales/portal-settings`: 대표·관리자만 허용(영업 403), 본문/쿼리 company_code 차단(400), `portal_settings.show_ledger` boolean 반영.
6. `GET /api/sales/portal-access-logs`: 대표·관리자만 허용(영업 403), 최신순 50건, IPv4 끝자리 가림(`211.36.12.*`) / IPv6 뒤 4블록 가림, cursor 같은 회사/거래처 문서 ID 검증(타사/타거래처/미존재 400 `INVALID_CURSOR`).

## 3. verify 실행 결과
명령: `node scripts/harness/error-leak-guard.mjs && node scripts/harness/kst-guard.mjs && npx tsc --noEmit -p . && npx eslint --max-warnings 0 src/app/api/sales/portal-invites src/app/api/sales/portal-users src/app/api/sales/portal-settings src/app/api/sales/portal-access-logs src/services/portal && npx vitest run src/app/api/sales src/services/portal src/lib/subscription && node scripts/harness/portal-auth-points.mjs && node scripts/harness/line-guard.mjs`
종료 코드: `exit 0`

### verify 출력 끝 10줄
```text
 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-p-5b

 Test Files  51 passed (51)
      Tests  286 passed (286)
   Start at  00:41:36
   Duration  5.89s (transform 4.44s, setup 0ms, import 56.15s, tests 1.27s, environment 9ms)

[Portal Auth Points Gate] PASS (모든 검사 통과)
[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```

## 4. 미처리 항목
- 없음 (전체 항목 완료)

## 5. 범위 밖 발견 사항
- 없음
