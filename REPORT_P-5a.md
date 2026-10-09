# REPORT P-5a — 포털 담당자 목록·초대 API (Attempt 2)

## 1. 수정한 파일 목록 (`owns` 대조)
- [x] `src/app/api/sales/portal-users/_auth.ts` (46줄) - owns 포함
- [x] `src/app/api/sales/portal-users/route.ts` (57줄) - owns 포함
- [x] `src/app/api/sales/portal-users/invite/route.ts` (75줄) - owns 포함
- [x] `src/services/portal/portalInvite.ts` (154줄) - owns 포함
- [x] `src/services/portal/portalInvite.test.ts` (185줄) - owns 포함
- [x] `src/services/portal/portalUserList.ts` (177줄) - owns 포함
- [x] `src/services/portal/portalUserList.test.ts` (117줄) - owns 포함
- [x] `src/app/api/sales/portal-users/isolation.test.ts` (170줄) - owns 포함
- [x] `REPORT_P-5a.md` - owns 포함

*모든 파일이 200줄 이하이며 UTF-8 (BOM 없음) 규격을 준수합니다.*

## 2. 항목별 구현 및 시험 결과 (Attempt 2 반영)
1. **`_auth.ts`**:
   - `authorizePortalAdmin(req)` 구현: 대표·관리자 또는 영업 쓰기 + 수주 승인 권한 검증.
   - 거부 시 `403 PORTAL_ADMIN_FORBIDDEN` 반환.
2. **`portalUserList.ts` / `route.ts`**:
   - `listPortalUsers(db, cc, clientId, nowMs, can_manage_settings)`:
     - 거래처 존재/삭제/소속 검증 (`NOT_FOUND` 404).
     - `PortalUsers` & `PortalInvites` 메모리 격리 필터링.
     - P-5-2 문구 키 (`RESET` 대기, `INVITE` 기한 지남 `1ms` 전/후 경계) 적용.
     - F7 건수 집계 (`SalesOrders`, `clientReceivables`, `TaxInvoices` 500건).
     - `show_ledger`, `can_manage_settings` 포함 F1-5 출력 스펙 완비.
   - `GET /api/sales/portal-users`:
     - `?client_id=` 필수 검증, 모르는 키 및 중복 키 400 차단.
3. **`portalInvite.ts` / `invite/route.ts` (Attempt 2 개선사항 완비)**:
   - ⓪ `buildInviteLink`로 `PUBLIC_APP_URL` 선검사 (실패 500, 쓰기 0, Auth 0).
   - ① 이메일 정규화 (실패 400 `INVALID_EMAIL`).
   - ② `adminAuth.getUserByEmail` & `PortalEmailClaims` 검사 (내부 직원 409 `EMAIL_NOT_ALLOWED`, 타사 409 `EMAIL_IN_OTHER_PORTAL`, 임시예약 통과).
   - ③ `ALREADY_ACTIVE` 409 차단, `DISABLED` 허용.
   - ④~⑦ **트랜잭션 순서 엄격화 (읽기 전부 → 계산 → 쓰기 전부)**:
     - `idempRef`, `pendingSnap`, `sameEmailSnap`, `compSnap`을 모두 먼저 읽은 후 계산 및 쓰기 수행.
     - 쓰기 후 읽기(reads after writes) 금지로 운영 500 원천 차단.
   - **한도 경계 엄격화**: `pendingSnap.size >= 200` 검증으로 200개째 시도 시 `409 INVITE_QUOTA` 반환.
   - **멱등 로그 보안 강화**:
     - `saved_response`에 `{ invite_id, expires_at, mail: { subject }, reissue_required: true }` 메타만 저장.
     - 초대 링크, 토큰 원문, 6자리 확인 코드, mail.body 원문 저장 배제.
   - `POST /api/sales/portal-users/invite`:
     - `Idempotency-Key` 헤더 필수 검증 및 zod strict 유효성 검사.
4. **테스트 통과 결과**:
   - `portalUserList.test.ts`: 통과 (5 tests)
   - `portalInvite.test.ts`: 통과 (8 tests - `createStrictTx` 엄격 트랜잭션 목, 200개째 409, 멱등 로그 토큰/코드/#t= 0회 노출 단언, 쓰기 뒤 읽기 차단 검증)
   - `isolation.test.ts`: 통과 (4 tests)
   - 전체 관련 테스트: 13 test files, 65 tests 전건 통과.

## 3. verify 실행 결과 (Exit Code: 0)
- `node scripts/harness/error-leak-guard.mjs`: PASS (매치 건수 94, 기준선 94 통과)
- `node scripts/harness/kst-guard.mjs`: PASS (기준선 86/2/1 유지)
- `npx tsc --noEmit -p .`: PASS (0 에러)
- `npx eslint --max-warnings 0 src/app/api/sales/portal-users src/services/portal`: PASS (0 경고/에러)
- `npx vitest run src/app/api/sales/portal-users src/services/portal src/lib/subscription`: PASS (13/13 files, 65/65 tests)
- `node scripts/harness/portal-auth-points.mjs`: PASS (허용 목록, 문자열 분할, 격리 등 모든 검사 통과)
- `node scripts/harness/line-guard.mjs`: PASS (200줄 초과 파일 개수 28개 기준선 통과)

### verify 마지막 10줄 출력
```
[Error Leak Guard] PASS: 에러 원문 노출 래칫 기준선 검사를 통과했습니다.
[kst-guard] 실측치: A(toLocale)=86, B(+9h)=2, C(JSX toISO)=1
[kst-guard] 기준선: A=86, B=2, C=1
[kst-guard] PASS: KST 래칫 기준선 검사를 통과했습니다.

 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-p-5a

 Test Files  13 passed (13)
      Tests  65 passed (65)
[Portal Auth Points Gate] PASS (모든 검사 통과)
[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```

## 4. 처리하지 못한 항목
- 없음 (PLAN.md Attempt 2 의 모든 요구사항을 100% 이행 완료).

## 5. 범위 밖이라 안 고친 발견 사항
- 없음 (계약 `owns` 외 임의 수정 없음).
