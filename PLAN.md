---
intent: "PGR37-UU5 — 조사 보고서(ag-inv-uu/REPORT_AG-INV-UU.md)의 해당 묶음 절을 그대로 이행: 화면·서버를 v2 로 실제 연결하고 실패하는 시험부터."
risk: medium
bundle: "W4 화면 연결 — 조사 보고서가 컴포넌트 3~6개 단위로 나눈 묶음 하나."
owns:
  - "src/app/[lang]/portal/ledger/page.tsx"
  - "src/app/[lang]/portal/account/page.tsx"
  - "src/components/portal/PasswordChangeCard.tsx"
  - "src/lib/portal/client/portalApi.ts"
  - "src/app/[lang]/portal/__tests__/portal_account_ledger.ui.test.tsx"
  - "src/lib/portal/password.test.ts"
  - "src/lib/portal/client/portalApi.test.ts"
  - "src/app/api/portal/auth/password/route.test.ts"
  - "src/services/portal/portalPasswordChange.test.ts"
  - "tests/pg/w4_u_http.test.ts"
  - "REPORT_PGR37-UU5.md"
owns_source: "클로드 확인(11-10) — 위 보고서의 묶음 절 owns 목록을 그대로 옮김(백틱 경로 추출). 통합 브랜치 da9e9ef3 기준."
verify: "npx tsc --noEmit && npx vitest run && node scripts/harness/modal-portal-guard.mjs && node scripts/harness/view-inline-guard.mjs && node scripts/harness/line-guard.mjs"
attempt: 1
open:
  - none
---

포그라운드로만. 하위 에이전트 금지. 커밋하지 마라. BOM 없이. 비밀값 출력 금지. 설계 문서는 읽지 마라.
**기능을 지우거나 항상 503 으로 바꾸거나 단언을 지우거나 느슨하게 하거나 시험 제한 시간을 늘려 통과시키는 것 금지(사장님 규칙). 가짜 fetch 가 요청 내용과 상관없이 성공을 주는 시험 금지 — 목은 경로·메서드·x-company-id 헤더가 맞을 때만 성공을 돌려준다. 못 고치면 파일:줄과 이유를 REPORT 에 적고 멈춘다.**

## 할 일 — 아래 절이 계약 본문이다(보고서에서 그대로 옮김)
1. 아래 "실패하는 시험 후보"를 먼저 쓰고 실패를 확인(원문을 REPORT 에).
2. 아래 목적대로 owns 안의 화면·훅·서버를 고쳐 시험을 통과시킨다. owns 밖 파일을 고쳐야 통과하는 경우 그 파일은 고치지 말고 REPORT 에 파일:줄과 이유.
3. 검증(포그라운드, Postgres 127.0.0.1:5432 확인 후): npx tsc --noEmit, npx vitest run, npx vitest run -c vitest.ui.config.mts, 서버 파일을 바꿨으면 npx vitest run -c vitest.pg.config.mts. 요약 줄 원문을 REPORT 최종 검증 절에.

### 묶음 5: U-U5 — 포털 거래원장 및 계정 관리 연결 계약 (4개 파일)
- **intent**: 거래 원장 및 계정 정보 수정, 비밀번호 변경 화면을 v2 엔드포인트 및 멱등키 체계로 100% 전환
- **owns**:
  - `src/app/[lang]/portal/ledger/page.tsx`
  - `src/app/[lang]/portal/account/page.tsx`
  - `src/components/portal/PasswordChangeCard.tsx`
  - `src/lib/portal/client/portalApi.ts`
  - `src/app/[lang]/portal/__tests__/portal_account_ledger.ui.test.tsx` (신규 제안)
- **실패하는 시험 후보**:
  - 이름: `should update contact name with idempotency key and fetch ledger balance from v2`
  - 단언:
    - `expect(mockFetch).toHaveBeenCalledWith('/api/v2/portal/me', expect.objectContaining({ method: 'PATCH', headers: expect.objectContaining({ 'Idempotency-Key': expect.any(String) }) }))`
    - `expect(mockFetch).toHaveBeenCalledWith('/api/v2/portal/ledger?from=2026-08-01&to=2026-11-10', expect.anything())`
    - `expect(screen.getByText('이름이 성공적으로 저장되었습니다.')).toBeInTheDocument()`
- **서버가 "없음"이라 막히는 항목**:
  - `PATCH /api/v2/portal/me` 프로필 이름 변경 엔드포인트 부재 (U-S 선행 필요).
  - `/api/v2/portal/ledger`에 기간별 미수 잔액(`balance`), 전기이월(`opening_balance`), 거래내역(`entries`) 시계열 집계 로직 부재.
- **이 화면에 있는 쓰기 버튼과 지금 멱등키 처리**:
  - ① 담당자 이름 수정 버튼 (`src/app/[lang]/portal/account/page.tsx:81`): `handleSaveName` (`:18`) -> `patchPortalMe` (`src/lib/portal/client/portalApi.ts:98`) 호출. 현재 `Idempotency-Key` 헤더가 전달되지 않아 **멱등키 미적용 (헤더 누락)** 상태임. 같은 작업 재시도 시에도 헤더 없음.
  - ② 비밀번호 변경 버튼 (`src/components/portal/PasswordChangeCard.tsx:111`): `handleChangePassword` (`:18`) -> `portalChangePassword` (`src/lib/portal/client/portalApi.ts:87`) 호출. 현재 `Idempotency-Key` 헤더가 설정되지 않아 **멱등키 미적용 (헤더 누락)** 상태임.
- **이 화면이 쓰는 기존 시험 파일 목록**:
  - `src/lib/portal/password.test.ts`
  - `src/lib/portal/client/portalApi.test.ts`
  - `src/app/api/portal/auth/password/route.test.ts`
  - `src/services/portal/portalPasswordChange.test.ts`
  - `tests/pg/w4_u_http.test.ts`


## 금지
- 기능·분기·라우트 삭제, 항상 503, 단언 삭제·완화, 시험 제한 시간 늘리기, 요청과 무관하게 성공을 주는 가짜 fetch.
- owns 밖 파일 수정, 커밋, 공용 클라이언트 src/lib/v2/client.ts 수정.
- 새 파일 200줄 초과(line-guard) — 시험은 새 파일로 나눈다.
- 화면 시험을 수집 경로 밖(tests/ui, tests/finance 등)에 두는 것. vitest.ui.config.mts:10-16 이 모으는 곳은 src/components/**/__tests__/*.ui.test.tsx·src/app/**/__tests__/*.ui.test.tsx 다. 전체 UI 실행 원문에 새 시험 파일 이름이 찍혀야 한다.
- tests/e2e 의 page.route 가 메서드·x-company-id 를 보지 않고 성공을 주는 것, route 처리기 안 expect.
- 시험 안에서 ALTER TABLE·CREATE·DROP 로 표 구조를 바꿔 통과시키는 것, 등록부·전수 시험에서 검사 대상을 필터로 빼는 것, v2 요청이 실패하면 옛 경로(/api/... v1·Firestore)로 조용히 넘어가는 대체 동작.
- v2 로 바꾼 쓰기 요청의 멱등키를 클릭마다 새로 만드는 것(같은 작업의 재시도는 같은 Idempotency-Key — v2Fetch 에 headers 로 넘긴다). useEffect·useCallback 의존성에 번역 함수 t 나 appUser 객체를 통째로 넣는 것(값으로 좁힌다).
- 아래 옛 데이터 출처 줄(조사 보고서 대조표)을 그대로 남긴 채 통과시키는 것. 각 줄은 v2 엔드포인트 호출로 바뀌어야 한다:
  | `[lang]/portal` | `src/app/[lang]/portal/page.tsx` | 옛 API · `fetchPortalSummary` (`src/lib/portal/client/portalApi.ts:105`)<br>옛 API · `fetchPortalShipments` (`:118`)<br>옛 API · `fetchPortalDeliveryNote` (`:123`) | 요약: **없음** (`/api/v2/portal/summary` 부재)<br>출하: `/api/v2/portal/shipments` (`src/app/api/v2/portal/shipments/route.ts:5`)<br>명세서: 부분 `/api/v2/portal/shipments/[id]` (`src/app/api/v2/portal/shipments/[id]/route.ts:4`) | 쓰기 없음 (조회 전용 대시보드) | 레거시의존 |
  | `[lang]/portal/login` | `src/app/[lang]/portal/login/page.tsx` | 옛 API · `portalLogin` (`src/lib/portal/client/portalApi.ts:75`)<br>**Firebase Auth 직접** · `signInWithCustomToken` (`src/app/[lang]/portal/login/page.tsx:5, 43`) | 세션 검증: `/api/v2/portal/me` (`src/app/api/v2/portal/me/route.ts:4`)<br>인증: Supabase Auth (`supabase.auth.signInWithPassword`) | 로그인 인증 및 토큰 획득: 옛 `POST /api/portal/auth/login` (`:35`) → 대응 v2: Supabase Auth SDK 로그인 | 레거시의존 |
  | `[lang]/portal/account` | `src/app/[lang]/portal/account/page.tsx` | 컨텍스트 구독 · `usePortal().me` (`src/components/portal/PortalContext.tsx:25`)<br>옛 API · `patchPortalMe` (`src/lib/portal/client/portalApi.ts:98`) | 조회: `/api/v2/portal/me` (`src/app/api/v2/portal/me/route.ts:4`)<br>수정: **없음** (`PATCH /api/v2/portal/me` 미구현, 현재 `GET`만 export) | ① 담당자 이름 수정 (`handleSaveName`, `:18`): 옛 `PATCH /api/portal/me` (`:24`) → 대응 v2: **없음** (`PATCH /api/v2/portal/me` 라우트 신설 필요)<br>② 로그아웃 (`logout`, `:107`): 옛 `POST /api/portal/auth/logout` + `signOut(auth)` → 대응 v2: Supabase Auth `signOut` | 레거시의존 |
  | `[lang]/portal/account` | `src/components/portal/PasswordChangeCard.tsx` | 옛 API · `portalChangePassword` (`src/lib/portal/client/portalApi.ts:87`) | 대응 v2: Supabase Auth SDK (`supabase.auth.updateUser({ password })`) 또는 포털 전용 비밀번호 변경 v2 엔드포인트 | 비밀번호 변경 (`handleChangePassword`, `:18`): 옛 `POST /api/portal/auth/password` (`:34`) → 대응 v2: Supabase Auth `updateUser` | 레거시의존 |
  | `[lang]/portal/orders` | `src/app/[lang]/portal/orders/page.tsx` | 옛 API · `fetchPortalOrders` (`src/lib/portal/client/portalApi.ts:109`) | `/api/v2/portal/orders` (`src/app/api/v2/portal/orders/route.ts:5`) | 쓰기 없음 (주문 목록 필터링 및 페이징 조회) | 레거시의존 (엔드포인트 존재, DTO 매핑 필요) |
  | `[lang]/portal/orders/[id]` | `src/app/[lang]/portal/orders/[id]/page.tsx` | 옛 API · `fetchPortalOrderDetail` (`src/lib/portal/client/portalApi.ts:114`) | `/api/v2/portal/orders/[id]` (`src/app/api/v2/portal/orders/[id]/route.ts:4`) | 쓰기 없음 (주문 품목 및 연결 출하 상세 조회) | 레거시의존 (엔드포인트 존재, 품목명/규격/출하연결 DTO 보강 필요) |
  | `[lang]/portal/shipments` | `src/app/[lang]/portal/shipments/page.tsx` | 옛 API · `fetchPortalShipments` (`src/lib/portal/client/portalApi.ts:118`)<br>옛 API · `fetchPortalDeliveryNote` (`:123`) | 출하목록: `/api/v2/portal/shipments` (`src/app/api/v2/portal/shipments/route.ts:5`)<br>명세서: 부분 `/api/v2/portal/shipments/[id]` (`src/app/api/v2/portal/shipments/[id]/route.ts:4`) | 쓰기 없음 (출하 목록 조회 및 배송추적 링크, 명세서 모달 열기) | 레거시의존 |
  | `[lang]/portal/invoices` | `src/app/[lang]/portal/invoices/page.tsx` | 옛 API · `fetchPortalInvoices` (`src/lib/portal/client/portalApi.ts:127`) | `/api/v2/portal/invoices` (`src/app/api/v2/portal/invoices/route.ts:5`) | 쓰기 없음 (세금계산서/청구서 목록 조회 및 페이징) | 레거시의존 (엔드포인트 존재, DTO 필드 매핑 필요) |
  | `[lang]/portal/ledger` | `src/app/[lang]/portal/ledger/page.tsx` | 옛 API · `fetchPortalLedger` (`src/lib/portal/client/portalApi.ts:132`) | 부분: `/api/v2/portal/ledger` (`src/app/api/v2/portal/ledger/route.ts:5`) | 쓰기 없음 (기간별 거래 원장 및 미수 잔액 조회) | 부분 (단순 미결목록만 반환, 시계열 집계 DTO 부재) |
  | 클라이언트 API | `src/lib/portal/client/portalApi.ts` | **Firebase Auth 직접** · `auth.currentUser.getIdToken` (`src/lib/portal/client/portalApi.ts:1, 37`)<br>옛 `/api/portal/*` 11개 라우트 페치 | `/api/v2/portal/**` (me, orders, shipments, invoices, ledger, documents) | ① 로그인: `POST /api/portal/auth/login`<br>② 로그아웃: `POST /api/portal/auth/logout`<br>③ 비번변경: `POST /api/portal/auth/password`<br>④ 프로필수정: `PATCH /api/portal/me` | 레거시의존 |
  | `portal/auth/login/route.ts` | `src/lib/portal/client/portalApi.ts:75` 호출; Firebase Custom Token 발급 및 로그인 잠금 정책 처리 | Supabase Auth API (`auth/v1/token`) + `GET /api/v2/portal/me` (`src/app/api/v2/portal/me/route.ts:4`) | Firebase Custom Token 방식을 폐기하고, Supabase Auth 세션으로 대체해야 함. |
  | `portal/auth/logout/route.ts` | `src/lib/portal/client/portalApi.ts:81` 호출; 세션 무효화 및 쿠키 정리 | Supabase Auth `signOut` | 서버리스 특성상 클라이언트 세션 파기 및 필요 시 감사 로그 기록으로 전환. |
  | `portal/auth/password/route.ts` | `src/lib/portal/client/portalApi.ts:87` 호출; 포털 사용자 비밀번호 검증 및 변경 | Supabase Auth `updateUser({ password })` | Supabase Auth를 통한 비밀번호 변경 또는 포털 전용 엔드포인트 연계 필요. |
  | `portal/invoices/route.ts` | `src/lib/portal/client/portalApi.ts:128` 호출; 거래처 발행 전자세금계산서 목록 조회 | `GET /api/v2/portal/invoices` (`src/app/api/v2/portal/invoices/route.ts:5`) | **v2 엔드포인트 구현 완료**. 단, 프론트엔드 기대 필드(`date`, `total`, `app_no`)와 v2 응답 필드(`issue_date`, `supply_amount_krw`, `approval_no`) 간 DTO 매핑 필요. |
  | `portal/ledger/route.ts` | `src/lib/portal/client/portalApi.ts:137` 호출; 기간별 거래 원장 및 미수 잔액 조회 | 부분: `GET /api/v2/portal/ledger` (`src/app/api/v2/portal/ledger/route.ts:5`) | 현재 v2는 `app.open_item` 목록만 반환함. 화면에서 기대하는 기간별 미수 잔액(`balance`), 전기이월(`opening_balance`), 거래내역(`entries`) 시계열 집계 로직이 결손되어 서버 집계 보강 필요. |
  | `portal/me/route.ts` | `src/lib/portal/client/portalApi.ts:95, 99` 호출; 포털 프로필 조회(`GET`) 및 이름 수정(`PATCH`) | `GET /api/v2/portal/me` (`src/app/api/v2/portal/me/route.ts:4`) | `GET`은 구현 완료되어 있으나, 담당자 이름을 수정하는 `PATCH /api/v2/portal/me` 엔드포인트가 **부재**함. |
  | `portal/orders/[id]/route.ts` | `src/lib/portal/client/portalApi.ts:115` 호출; 주문 상세, 품목별 규격·출하량, 연결 출하 내역 조회 | `GET /api/v2/portal/orders/[id]` (`src/app/api/v2/portal/orders/[id]/route.ts:4`) | **v2 엔드포인트 구현 완료**. 단, 품목 테이블(`app.item`) 조인을 통한 품목명/규격 반환 및 연결된 출하 내역(`shipments`) DTO 보강 필요. |
  | `portal/orders/route.ts` | `src/lib/portal/client/portalApi.ts:110` 호출; 거래처 주문 목록 조회 및 상태 필터링 | `GET /api/v2/portal/orders` (`src/app/api/v2/portal/orders/route.ts:5`) | **v2 엔드포인트 구현 완료**. 응답 필드(`document_no` → `order_number`, `order_date` → `created_at` 등) 매핑 필요. |
  | `portal/shipments/[id]/delivery-note/route.ts` | `src/lib/portal/client/portalApi.ts:124` 호출; 거래명세서 출력용 공급자·공급받는자·단가·합계 조회 | 부분: `GET /api/v2/portal/shipments/[id]` (`src/app/api/v2/portal/shipments/[id]/route.ts:4`) | 명세서 인쇄용 DTO(`PortalDeliveryNoteView`)를 반환하는 전용 엔드포인트 또는 `[id]` DTO 확장 필요. |
  | `portal/shipments/route.ts` | `src/lib/portal/client/portalApi.ts:119` 호출; 출하/배송 목록 및 운송장 정보 조회 | `GET /api/v2/portal/shipments` (`src/app/api/v2/portal/shipments/route.ts:5`) | **v2 엔드포인트 구현 완료**. 택배사명/운송장번호 조인 필드 대조 필요. |
  | `portal/summary/route.ts` | `src/lib/portal/client/portalApi.ts:106` 호출; 미결 주문 건수, 당월 출하 건수, 미수 잔액 요약 집계 | 대응 v2: **없음** | 포털 메인 대시보드 요약 집계 전용 라우트(`GET /api/v2/portal/summary`) 신설 필요. |
