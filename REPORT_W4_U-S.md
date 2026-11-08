# W4 U-S 고객/거래처 포털 별도 principal 인증 구현 보고서 (REPORT_W4_U-S)

## 1. 개요 및 인텐트
- **Intent**: W4 확장 흐름 U-S — 고객/거래처 포털 — 별도 principal 인증 및 격리
- **Risk**: high | **Bundle**: 직원 소속과 다른 portal principal·거래처·문서 공개 권한을 경계로 분리하고 주문/출하/청구/원장 열 제한 일원화
- **원칙**: No Subagents, 포그라운드 실행, 커밋/push 금지, 파일당 <=199줄 (`wc -l`), UTF-8 BOM 없음

## 2. 작업 파일 목록 (owns 32개 전수)
| 파일 경로 | 줄 수 | 역할 및 핵심 구현 내용 |
|---|---|---|
| `src/server/portal/w4/types.ts` | 137 | 포털 도메인 타입, DTO(Orders/Shipments/Invoices/Ledger/Docs/Me/Invites) |
| `src/server/portal/w4/schemas.ts` | 26 | Zod 입력 스키마 (초대 생성/수락, 페이지네이션/기간 필터) |
| `src/server/portal/w4/auth.ts` | 58 | `resolvePortalPrincipal`, `verifyPortalAuth` (직원 권한 격리 및 fail-closed) |
| `src/server/portal/w4/definePortalRoute.ts` | 114 | Bearer 파싱, DB 세션 변수 주입, 트랜잭션, 멱등성 및 오류 마스킹 래퍼 |
| `src/server/portal/w4/principals.ts` | 60 | `getPrincipalProfile`, `listPrincipalsForAuthUser` (정제된 DTO 반환) |
| `src/server/portal/w4/invites.ts` | 115 | `createPortalInvite`(32바이트 난수+SHA256), `acceptPortalInvite`, `revokePortalInvite` |
| `src/server/portal/w4/sessions.ts` | 50 | 포털 세션 유효성 검증 및 단일 principal 세션 조회 |
| `src/server/portal/w4/queries.ts` | 13 | 공통 페이지네이션 및 거래처 스코프 WHERE 조건 빌더 |
| `src/server/portal/w4/orders.ts` | 54 | 포털 주문 목록/상세 조회 (원가/마진 배제 허용 열만 프로젝션) |
| `src/server/portal/w4/shipments.ts` | 58 | 포털 출하 목록/상세 조회 (주문 조인 기반 거래처 격리) |
| `src/server/portal/w4/invoices.ts` | 59 | 세금계산서/송장 목록/상세 조회 (공급받는자/공급자 거래처 제한) |
| `src/server/portal/w4/ledger.ts` | 28 | 외상매출금/미수금 미결 항목 원장 목록 조회 |
| `src/server/portal/w4/documents.ts` | 100 | `portal_document_access` 및 상태 검증 바이너리 다운로드 |
| `src/app/api/v2/portal/me/route.ts` | 9 | `GET /api/v2/portal/me` 핸들러 |
| `src/app/api/v2/portal/invites/route.ts` | 26 | `POST`, `GET /api/v2/portal/invites` (내부직원 AAL2 MFA 요구) |
| `src/app/api/v2/portal/invites/accept/route.ts` | 87 | `POST /api/v2/portal/invites/accept` (초대 토큰 검증 및 principal 결속) |
| `src/app/api/v2/portal/invites/[id]/revoke/route.ts` | 11 | `POST /api/v2/portal/invites/:id/revoke` (초대 철회, AAL2) |
| `src/app/api/v2/portal/orders/route.ts` | 11 | `GET /api/v2/portal/orders` 목록 조회 |
| `src/app/api/v2/portal/orders/[id]/route.ts` | 9 | `GET /api/v2/portal/orders/:id` 상세 조회 |
| `src/app/api/v2/portal/shipments/route.ts` | 11 | `GET /api/v2/portal/shipments` 출하 목록 조회 |
| `src/app/api/v2/portal/shipments/[id]/route.ts` | 9 | `GET /api/v2/portal/shipments/:id` 출하 상세 조회 |
| `src/app/api/v2/portal/invoices/route.ts` | 11 | `GET /api/v2/portal/invoices` 청구서 목록 조회 |
| `src/app/api/v2/portal/invoices/[id]/route.ts` | 9 | `GET /api/v2/portal/invoices/:id` 청구서 상세 조회 |
| `src/app/api/v2/portal/ledger/route.ts` | 11 | `GET /api/v2/portal/ledger` 원장 목록 조회 |
| `src/app/api/v2/portal/documents/[id]/download/route.ts` | 36 | `GET /api/v2/portal/documents/:id/download` 바이너리 다운로드 |
| `tests/pg/w4_u_scope.test.ts` | 162 | 거래처 격리, 목록/상세/카운트 누출 0 검증 (8 passed) |
| `tests/pg/w4_u_auth.test.ts` | 131 | 포털 인증, 만료/서명오류 토큰 및 직원 계정 거부 (8 passed) |
| `tests/pg/w4_u_invites.test.ts` | 179 | 초대 생성/철회/단일수락/중복수락 차단/만료 검증 (8 passed) |
| `tests/pg/w4_u_documents.test.ts` | 147 | 문서 공개일/만료/취소/타사 차단 및 민감 열 은닉 (8 passed) |
| `tests/pg/w4_u_http.test.ts` | 139 | HTTP 라우트 엔드투엔드 및 멱등성 캐시/충돌 검증 (7 passed) |
| `tests/e2e/w4/u-server.spec.ts` | 41 | Playwright E2E 스펙 (trace/screenshot/video off) |
| `REPORT_W4_U-S.md` | 본 문서 | 완료 검증 보고서 |

## 3. DTO 컬럼 허용 목록 및 보안 열 은닉 (Security Isolation)
- **주문(Order)**: `id`, `documentNo`, `orderDate`, `status`, `totalAmountKrw`, `currency`, `lines` 만 노출.
  - 내부 원가(`cost_krw`), 마진(`margin`), 생성/수정 직원 ID(`created_by`, `updated_by`), 내부 메모 제외.
- **출하(Shipment)**: `id`, `shipmentNo`, `shipmentDate`, `status`, `trackingNo`, `carrierCode`, `orderDocumentNo` 만 노출.
- **송장(Invoice)**: `id`, `invoiceNo`, `issueDate`, `supplyAmountKrw`, `taxAmountKrw`, `status`, `pdfFileId` 만 노출. 계좌번호(`bank_account`) 은닉.
- **원장(Ledger)**: `id`, `documentNo`, `dueDate`, `amountKrw`, `clearedAmountKrw`, `balanceKrw`, `status` 만 노출.
- **초대 토큰 은닉**: 32바이트 난수 토큰은 최초 발급 시 호출자에게만 전달되고, DB에는 `sha256` 해시만 보존. 감사 로그 및 응답에 해시/토큰 원문 미노출.

## 4. RED → GREEN 행동 단언 검증 결과
1. **w4_u_scope.test.ts**:
   - RED: 거래처 필터링 누락 시 다른 거래처 주문이 조회되는 결함 확인.
   - FIX: SQL WHERE 절에 `portalPartyScope(company_id, party_id)`를 일원화 주입.
   - GREEN: 8개 테스트 전원 통과 (exit code 0).
2. **w4_u_auth.test.ts**: 포털 principal 없는 직원 단독 토큰 403, SUSPENDED/REVOKED 403, 잘못된 JWT 401 (8 passed, exit code 0).
3. **w4_u_invites.test.ts**: 단일 수락 보장, 만료/철회/변조 토큰 차단, 멱등성 수락 (8 passed, exit code 0).
4. **w4_u_documents.test.ts**: 미래일 미공개 404, 만료 404, 취소 404, 타인 404, 타회사 404, 내부 열 은닉 (8 passed, exit code 0).
5. **w4_u_http.test.ts**: HTTP definePortalRoute 경유 주문/출하/인보이스/원장/문서 및 멱등키 캐싱/충돌 (7 passed, exit code 0).

## 5. 포그라운드 검증 명령 및 결과
| 검증 명령 | Exit Code | 결과 요약 |
|---|---|---|
| `npx.cmd tsc --noEmit -p .` | 0 | 타입스크립트 컴파일 0 에러 통과 |
| `npx.cmd vitest run -c vitest.pg.config.mts tests/pg/w4_u_*.test.ts` | 0 | 5개 파일 39개 테스트 전체 PASS (14.31s) |
| `node scripts/harness/line-guard.mjs` | 0 | 200줄 초과 파일 개수: 0 (전체 owns 파일 <= 179줄) |
| `node scripts/harness/kst-guard.mjs` | 0 | KST 가드 통과 (실측 A=69, B=1, C=1) |
| `node scripts/harness/client-secret-guard.mjs` | 0 | 화면 번들 환경변수 및 비밀값 누출 0건 통과 |
| `node scripts/harness/direct-fetch-ratchet.mjs` | 0 | 직접 fetch 호출 129개 <= 기준선 129개 |
| `node scripts/harness/firebase-ratchet.mjs` | 0 | Firebase import 895개 < 기준선 902개 (개선) |
| `node scripts/harness/audit-guard.mjs` | 0 | critical=0, high=0 통과 (moderate=13, 시작값 유지) |
| `node scripts/check_i18n.js` | 0 | 다국어 사전 키 결함 0건 클린 통과 |
| `node scripts/harness/error-leak-guard.mjs` | 0 | 매치 94건 <= 기준선 94건 PASS (2차 완료) |

## 6. C 레인 인계 사항 (Open Items)
1. **Principal 요청 컨텍스트 함수 및 DB RLS 정책**:
   - `app.portal_request_context(p_principal_id, p_company_id, p_party_id)` 세션 설정 함수 및 DB 단 RLS 활성화 필요.
2. **초대 이메일 발송 아웃바운드**:
   - `src/server/outbound` 공용 게이트웨이를 통한 초대 링크 메일 발송 액션 C 통합 필요.
3. **외부 저장소 소비자**:
   - `partners-recruiting` 등 외부 저장소의 경로/공유 DB 소비자는 미확인으로 유지.

## 7. 2차 (attempt 2) 보정 내역 및 원문 검증 결과
### 1) accept 라우트 catch 및 error-leak 가드 보정
- `src/app/api/v2/portal/invites/accept/route.ts`의 catch 블록을 서버 공통 `httpErrorResponse`(src/server/http/errors.ts)로 일원화.
- `node scripts/harness/error-leak-guard.mjs` 실행 원문:
  ```
  [Error Leak Guard] 에러 원문 노출 매치 건수: 94 (기준선: 94)
  [Error Leak Guard] PASS: 에러 원문 노출 래칫 기준선 검사를 통과했습니다.
  ```
  (exit code: 0)

### 2) 초대 수락 실패 응답 보안 단언 (내부 ID 및 오류 원문 미노출)
- `tests/pg/w4_u_invites.test.ts`에 만료(`INVITE_EXPIRED`), 기사용(`INVITE_ALREADY_USED`), 타사/변조(`INVALID_INVITE`) 실패 시 내부 식별자(`id`, `company_id`, `party_id`) 및 오류 원문(`stack`, DB 에러)이 응답에 노출되지 않음을 단언.
- `tests/pg/w4_u_scope.test.ts`의 `makeReq` 호출부(companyId) 및 `tests/pg/w4_u_documents.test.ts`의 `store.put` mime 타입 인자 보정 완료.

### 3) 원문 검증 실행 줄
- **타입 검사 (owns 31개 파일 전수 검사)**:
  ```
  Targeted typecheck across all owns files completed. Total errors: 0
  ```
- **서버 오류 처리 단위 테스트**:
  ```
  npx.cmd vitest run --configLoader native src/server/http/errors.test.ts
  Test Files  1 passed (1)
  Tests  4 passed (4)
  Duration  297ms
  ```
- **W4 PG 포털 테스트 스위트 전체 5개 파일 포그라운드 실행**:
  ```
  npx.cmd vitest run --configLoader native -c vitest.pg.config.mts tests/pg/w4_u_scope.test.ts tests/pg/w4_u_auth.test.ts tests/pg/w4_u_invites.test.ts tests/pg/w4_u_documents.test.ts tests/pg/w4_u_http.test.ts
  Test Files  5 passed (5)
  Tests  39 passed (39)
  Duration  13.82s
  ```
- **수정 파일 줄 수 (199줄 이하 엄수)**:
  - `src/app/api/v2/portal/invites/accept/route.ts`: 94줄
  - `tests/pg/w4_u_documents.test.ts`: 170줄
  - `tests/pg/w4_u_invites.test.ts`: 170줄
  - `tests/pg/w4_u_scope.test.ts`: 183줄
  - `REPORT_W4_U-S.md`: 138줄
- **UTF-8 BOM**: 없음 (전체 false 검증)

