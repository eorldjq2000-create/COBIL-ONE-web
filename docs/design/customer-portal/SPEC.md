# 고객 조회 포털 — SPEC
## 1. 라우트 (`src/app/[lang]/portal/…`, 내부 직원 화면과 **레이아웃 분리** — 사이드바·내부 Provider 없음)
| 경로 | API | 내용 |
|---|---|---|
| `/portal/login` | POST `/api/portal/auth/login` | 이메일·비밀번호, 서버가 커스텀 토큰 → Firebase `signInWithCustomToken`, 기기 쿠키는 서버가 설정 |
| `/portal` | GET `/api/portal/me`, `/summary` | 회사명·미결 주문·이번 달 출하·미수 잔액 카드 |
| `/portal/orders`, `/portal/orders/[id]` | GET orders, orders/[id] | 상태 탭·기간 필터·페이지 |
| `/portal/shipments` | GET shipments, `shipments/[id]/delivery-note` | 거래명세서 보기·PDF |
| `/portal/invoices` | GET invoices | 청구서 목록 |
| `/portal/ledger` | GET ledger | 기간별 원장·잔액 |
| `/portal/account` | POST `/api/portal/auth/password`, `/logout` | 비밀번호 변경·로그아웃 |
## 2. 규칙
- 구현 첫 단계: 각 API 의 실제 응답 형태를 라우트 코드·시험에서 읽어 `src/lib/portal/client/types.ts` 로 정리(지어내기 금지).
- 인증 가드: 기존 `src/lib/portal/portalRouteGuard.logic.ts`·`portalClaim` 재사용, 내부 직원 토큰으로 포털 접근·포털 토큰으로 내부 화면 접근 둘 다 차단.
- 오류: 서버 코드(RATE_LIMITED·LOCKED·INVALID_CREDENTIALS 등 P-4b1 정의)를 한국어 문구로 매핑, 원문 노출 금지.
- 금액 `원`, KST, 화면 `t()`(ko.json 만, D3), 파일 ≤199줄, 모달 `ModalPortal`.
- 메뉴 `sales?tab=portal` disabled 해제(`src/data/erpModules/business.ts:31`) + 메뉴 시험.
## 3. 시험
로그인 성공·실패 코드별 문구, 가드(포털↔내부 교차 차단), 응답 파서, 375px 가로스크롤 0(E2E-7 대상 추가).
