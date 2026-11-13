# REPORT: PGR80-SMALLFIX

## §0 실패 기록 (수정 전 실패 메시지)

`tests/pg/pgr80_portal_accept_cobil_app.test.ts` 최초 실행 결과: 6 failed, 1 passed (A6 제외 전원 실패)

- **A1** `cobil_app 에서 초대 수락이 200 이고 principal 이 생긴다`:
  - `AssertionError: expected 400 to be 200`
  - 원인: `cobil_app` 역할이 세션 컨텍스트 없이 `app.portal_invite`를 조회할 때 RLS 정책에 의해 0행이 반환되어 항상 `400 INVALID_INVITE` 발생.
- **A2** `같은 Idempotency-Key 재요청은 200 과 같은 principal_id`:
  - `AssertionError: expected 400 to be 200`
  - 원인: 첫 수락 자체가 `400 INVALID_INVITE`로 실패하여 멱등성 레코드가 생성되지 않음.
- **A3** `다른 키로 재요청하면 400 INVITE_ALREADY_USED, company_id 노출 없음, 멱등 기록 0`:
  - `AssertionError: expected 400 to be 200` (첫 수락이 400 INVALID_INVITE).
- **A4** `다른 사용자가 이미 수락된 초대로 요청하면 400 INVITE_ALREADY_USED`:
  - `AssertionError: expected 400 to be 200` (첫 수락이 400 INVALID_INVITE).
- **A5** `만료 초대는 400 INVITE_EXPIRED 이고 초대 상태가 EXPIRED 로 남는다`:
  - `AssertionError: expected 'INVALID_INVITE' to be 'INVITE_EXPIRED'`
  - 원인: 만료 여부를 판별하기 전에 RLS로 인해 초대를 찾지 못해 `INVALID_INVITE` 반환.
- **A7** `함수 권한: PUBLIC 실행 불가, cobil_app 실행 가능`:
  - `error: function "app.accept_portal_invite(bytea, uuid)" does not exist`

---

## 변경 파일 및 라인 요약

### §1 마이그레이션
- `db/migrations/0064_portal_invite_accept.sql` (1-44행):
  - `app.accept_portal_invite(p_token_hash bytea, p_auth_user_id uuid)` SECURITY DEFINER 함수 생성
  - PENDING 상태 검증, 만료 처리, 원자적 ACCEPTED 전이 및 `app.portal_principal` INSERT/UPDATE
  - `revoke all on function ... from public; grant execute ... to cobil_app;`

### §2 포털 초대 수락 cobil_app RLS 우회 및 멱등성
- `src/server/portal/w4/invites.ts` (51-73행):
  - `acceptPortalInvite` 본문을 `app.accept_portal_invite` DB 함수 단일 호출로 변경
  - `PortalInviteAcceptResult` 타입 및 `PORTAL_INVITE_ERROR_MESSAGES` 상수 export
- `src/app/api/v2/portal/invites/accept/route.ts` (4-6행, 44-106행):
  - `HttpError`, `PORTAL_INVITE_ERROR_MESSAGES` import 추가
  - 초대 수락 완료 후 생성된 `principal_id`와 `company_id`로 `app.portal_begin_request` 호출
  - 멱등성 캐시 조회 및 `outbox_event` 저장 처리, 재요청/만료 에러 시 안전한 HTTP 에러 응답 반환

### §3 skippedLinks 경고 토스트 및 i18n
- `src/app/[lang]/orders/shipments/components/ShipmentRowActions.tsx` (65-72행, 104-111행):
  - 출하 확정 후 `res?.skippedLinks?.length` 확인 시 `toast.warning(t('출하는 처리됐지만 회계 전표가 자동으로 만들어지지 않았습니다. 회계 설정을 확인하세요.'))` 출력
- `src/components/sales/frames/SalesShipmentFrame.tsx` (64-71행):
  - 출하 처리 완료 후 `res?.skippedLinks?.length` 확인 시 동일 경고 토스트 출력
- `src/locales/ko.json` (7003행): 한국어 번역 키 추가
- `src/locales/en.json` (6981행): 영어 번역 추가
- `src/locales/ja.json` (6955행): 일본어 번역 추가
- `src/locales/zh.json` (6953행): 중국어 번역 추가
- `src/lib/v2/__tests__/skippedLinks_toast.ui.test.tsx` (1-65행): K1, K2 UI 테스트 케이스 작성

### §4 자동갱신 예외 로그
- `src/server/billing/autopay/renewal.ts` (149-152행):
  - `catch (err)` 블록에서 민감 정보(message, stack, 카드/빌링키)를 제외하고 `subscriptionId`와 정제된 `code`만 `console.error`로 로깅

---

## 시험 결과

- `tests/pg/pgr80_portal_accept_cobil_app.test.ts`: 7 / 7 통과
- `tests/pg/w4_u_invites.test.ts`: 6 / 6 통과
- `tests/pg/w4_u_http.test.ts`: 9 / 9 통과
- `tests/pg/pgr71_portal_cobil_app.test.ts`: 4 / 4 통과
- `tests/pg/begin_request.test.ts`: 7 / 7 통과
- `tests/pg/w4_bs2_autopay_renewal.test.ts`: 3 / 3 통과
- `src/lib/v2/__tests__/skippedLinks_toast.ui.test.tsx`: 2 / 2 통과
- **PG 테스트 총합**: 36 / 36 통과 (Exit code: 0)
- **UI 테스트 총합**: 2 / 2 통과 (Exit code: 0)

### 게이트 검증
- `npm run check-i18n`: 0 errors 통과 (Exit code: 0)
- `npx tsc --noEmit -p .`: 오류 없음 통과 (Exit code: 0)
- `npm run typecheck:strict`: 오류 없음 통과 (Exit code: 0)
- `node scripts/harness/line-guard.mjs`: 200줄 초과 파일 0개 통과 (Exit code: 0)
- `node scripts/harness/modal-portal-guard.mjs`: 위반 0건 통과 (Exit code: 0)
- `node scripts/harness/view-inline-guard.mjs`: 위반 0건 통과 (Exit code: 0)
- `node scripts/harness/error-leak-guard.mjs`: 94건 (기준선 94건 일치) 통과 (Exit code: 0)
- `npm run lint`: 오류 0건, 경고 220건 (기준선 220건 일치) 통과 (Exit code: 0)

---

## 남은 막음
- 없음
