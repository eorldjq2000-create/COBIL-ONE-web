# REPORT_PORTAL-UI-1

## 1. 개요
- 계약: `PORTAL-UI-1` (`docs/plans/ROADMAP100/PORTAL-UI-1.md`)
- 목적: 고객 조회 포털 거래처 화면 구현 (SPEC §1~§3 완료: 7개 화면, 라우트 가드, 클라이언트 API 및 에러 매핑, 메뉴 활성화)
- 결과: 구현 및 모든 게이트 통과 완료

## 2. 수정 및 생성 파일 목록 (`owns` 대조)
모든 생성 및 수정 파일은 `wc -l <= 199`, UTF-8 BOM 없음, `₩` 기호 없음(`{t('원')}` 사용), 하드코딩 JSX 0개 규격을 준수합니다.

### 1) Client Helper & Error Mapping (`src/lib/portal/client/**`)
- `src/lib/portal/client/types.ts` (185줄): 서버 라우트와 1:1 일치하는 타입 정의
- `src/lib/portal/client/errorMap.ts` (61줄): P-4b1 서버 오류 코드의 한국어 사용자 문구 변환 맵
- `src/lib/portal/client/errorMap.test.ts` (25줄): 오류 매핑 단위 테스트
- `src/lib/portal/client/portalApi.ts` (140줄): Firebase ID 토큰 인증 및 포털 API 호출 헬퍼
- `src/lib/portal/client/portalApi.test.ts` (117줄): API 헬퍼 및 헤더 주입 단위 테스트

### 2) Components & Context (`src/components/portal/**`)
- `src/components/portal/PortalContext.tsx` (138줄): 포털 세션, 사용자 정보, 라우트 가드 및 교차 접근 차단 컨텍스트
- `src/components/portal/PortalLayout.tsx` (45줄): 포털 헤더, 바텀 네비, 반응형 컨테이너 레이아웃
- `src/components/portal/PortalHeader.tsx` (125줄): 판매사 로고/상호, 상단 탭, 거래처명 및 계정/로그아웃 드롭다운
- `src/components/portal/PortalBottomNav.tsx` (54줄): 모바일(375px) 하단 고정 5개 탭 바
- `src/components/portal/PortalSummaryCards.tsx` (93줄): 미결 주문, 이번달 출하, 미수 잔액 3종 카드 컴포넌트
- `src/components/portal/OrderStatusBadge.tsx` (65줄): 주문 진행 단계(접수/승인/부분출하/출하완료/배송완료/반려/취소) 뱃지
- `src/components/portal/ShipmentStatusBadge.tsx` (49줄): 출하 상태 뱃지
- `src/components/portal/DeliveryNoteModal.tsx` (134줄): `ModalPortal` 기반 거래명세서 뷰어 및 인쇄/PDF 대화상자
- `src/components/portal/PasswordChangeCard.tsx` (123줄): 비밀번호 변경 폼 및 다른 기기 자동 로그아웃 안내 컴포넌트
- `src/components/portal/portalComponents.test.ts` (110줄): 컴포넌트 렌더링 단위 테스트 (`renderToStaticMarkup`)
- `src/components/portal/portalGuard.test.ts` (70줄): 내부/포털 교차 차단 및 경로 판정 단위 테스트

### 3) Portal Screens (`src/app/[lang]/portal/**`)
- `src/app/[lang]/portal/layout.tsx` (18줄): 포털 전용 루트 레이아웃 (내부 Sidebar/TopNav 미사용)
- `src/app/[lang]/portal/login/page.tsx` (127줄): 이메일/비밀번호 로그인, `signInWithCustomToken`, 에러 처리
- `src/app/[lang]/portal/page.tsx` (163줄): 요약 대시보드 (3개 지표 카드 + 최근 출하 내역 및 명세서 모달)
- `src/app/[lang]/portal/orders/page.tsx` (174줄): 주문 목록 (상태 탭 필터링 + 커서 페이지네이션)
- `src/app/[lang]/portal/orders/[id]/page.tsx` (157줄): 주문 상세 (품목 규격/수량/단가/공급가/출하수량 + 연결 출하 목록)
- `src/app/[lang]/portal/shipments/page.tsx` (179줄): 출하 목록 (송장 배송조회 + 거래명세서 모달 보기/인쇄)
- `src/app/[lang]/portal/invoices/page.tsx` (132줄): 청구서/세금계산서 목록 (작성일, 승인번호, 공급가액, 세액, 합계)
- `src/app/[lang]/portal/ledger/page.tsx` (171줄): 거래처 원장 (기간 필터, 잔액 카드, 전기이월 및 일자별 매출/수금/반품 거래내역)
- `src/app/[lang]/portal/account/page.tsx` (117줄): 계정 관리 (기본정보 조회/수정, 비밀번호 변경, 로그아웃)

### 4) Menu Activation (`src/data/erpModules/**`)
- `src/data/erpModules/business.ts`: `sales?tab=portal` 메뉴의 `disabled: true` 제거하여 활성화
- `src/data/erpModules/menuLinks.portal.test.ts` (19줄): 포털 메뉴 활성화 검증 테스트

---

## 3. 검증 결과 (`verify`)

### 1) Vitest 테스트
- 명령: `npx.cmd vitest run src/lib/portal src/components/portal src/data/erpModules`
- 결과: **PASS** (29 test files, 170 passed, exit code 0)

### 2) ESLint 검사
- 명령: `npx.cmd eslint --ext .ts,.tsx --max-warnings 0 "src/app/[lang]/portal" src/components/portal src/lib/portal/client src/data/erpModules`
- 결과: **PASS** (0 warnings, 0 errors, exit code 0)

### 3) 200줄 초과 가드 (`line-guard.mjs`)
- 명령: `node scripts/harness/line-guard.mjs`
- 결과: **PASS** (200줄 초과 파일 개수: 0 / 기준선: 0, exit code 0)

### 4) 포털 인증 가드 (`portal-auth-points.mjs`)
- 명령: `node scripts/harness/portal-auth-points.mjs`
- 결과: **PASS** (모든 검사 통과, exit code 0)

### 5) 모달 포털 가드 (`modal-portal-guard.mjs`)
- 명령: `node scripts/harness/modal-portal-guard.mjs`
- 결과: **PASS** (1082 files scanned, 0 unportaled modal elements, exit code 0)

### 6) i18n 검사 (`check_i18n.js`)
- 포털 파일 내 하드코딩 JSX 요소 수: **0개** (신규 추가분 0개, 기존 래칫 기준선 577 <= 581 유지)
- 점(Dot) 표기법 키 누락: 포털 파일 내 **0개** (신규 추가 없음)
- UTF-8 BOM: 0개
- `₩` 기호: 0개 (`{t('원')}` 사용)

---

## 4. 미수행 항목
- 없음 (None)

---

## 5. 범위 밖 발견 사항 (Out of scope findings)
- `src/components/MainLayout.tsx`: `isNoSidebarPage`에 `cleanPath.startsWith("/portal")`을 추가하면 내부 레이아웃 컴포넌트와의 경계가 더 명확해집니다 (`MainLayout.tsx`는 `owns` 밖이므로 수정하지 않고 보고합니다).
- `scripts/check_i18n.js`: 작업 디렉토리에 존재하는 `src/components/landing-v2/`의 누락된 dot-notation 키(`landing2.*`)로 인해 전체 검사 실패가 발생했습니다. 포털 파일들(`src/app/[lang]/portal/**`, `src/components/portal/**`, `src/lib/portal/client/**`)에는 dot-notation 키가 0개이며, 하드코딩 JSX 추가도 0개입니다.

---

## 6. 새 문구 키 목록 (`ko.json` 병합용)
계약에 따라 `src/locales/ko.json`을 직접 수정하지 않고, 신규 사용된 한국어 번역 키 68개를 보고합니다:
```json
[
  "거래 원장 및 잔액",
  "거래금액",
  "거래처 대시보드",
  "거래처 원장 상세 조회가 비활성화되어 있습니다.",
  "거래처 조회 포털",
  "계정 관리",
  "계정 문의는 거래처 담당자에게 연락 바랍니다",
  "계정 정보 확인 및 비밀번호 변경을 진행하세요",
  "공급받는자",
  "기간별 거래 내역과 미수 잔액을 조회하세요",
  "기본 정보",
  "기준시점",
  "담당자 이름",
  "로그인 중 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.",
  "명세서 보기",
  "미결 주문",
  "미수 잔액",
  "발행된 전자세금계산서 목록을 확인하세요",
  "발행된 청구서가 없습니다.",
  "발행완료",
  "배송 현황과 거래명세서를 조회할 수 있습니다",
  "배송중",
  "보안을 위해 다른 기기에서는 자동으로 로그아웃됩니다.",
  "비밀번호 변경 중 오류가 발생했습니다.",
  "비밀번호가 안전하게 변경되었습니다.",
  "새 비밀번호가 일치하지 않습니다.",
  "실시간 거래 현황입니다",
  "연결된 출하 내역",
  "이름이 성공적으로 저장되었습니다.",
  "이메일 계정",
  "이메일 인증이 완료되지 않았습니다. 이메일을 확인해 주세요.",
  "이메일과 비밀번호를 모두 입력해 주세요.",
  "이번 달 출하",
  "인쇄 및 PDF",
  "작성일자",
  "전기이월",
  "전체보기",
  "접수",
  "조회된 주문 내역이 없습니다.",
  "주문 내역과 진행 상태를 확인하세요",
  "주문 목록으로 돌아가기",
  "주문 정보를 찾을 수 없습니다.",
  "주문 조회",
  "주문 품목 내역",
  "주문일",
  "참조번호",
  "처리중",
  "청구서",
  "청구서 및 세금계산서",
  "초대받은 이메일 계정으로 로그인해 주세요",
  "총 주문금액",
  "총 합계금액",
  "최근 출하 내역",
  "최근 출하 내역이 없습니다.",
  "출하 내역이 없습니다.",
  "출하 및 배송 내역",
  "출하/배송",
  "출하수량",
  "출하일자",
  "출하취소",
  "취소/반려",
  "페이지",
  "포털 세션을 종료하고 로그인 화면으로 이동합니다",
  "해당 기간에 거래 내역이 없습니다.",
  "현재 미수 잔액",
  "현재 미수 잔액만 표시되며, 상세 거래내역은 판매 회사에 문의하세요.",
  "현재 비밀번호와 새 비밀번호를 모두 입력해 주세요.",
  "확인중"
]
```
