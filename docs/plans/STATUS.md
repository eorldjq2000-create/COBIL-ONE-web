# 코빌원(MY-DB) 100% 완성 진행 현황 — 세션 인계용

> **메인 플랜은 `docs/plans/MASTER_PLAN.md` — 세션이 끊기면 그 문서부터 읽는다.** 이 파일은 초기 진행 현황(보조). 작업 브랜치: `claude/festive-meitner-sqhqa6` (운영 `main` 배포는 사장님 확인 후).
> 최종 갱신: 2026-11-03 (클로드 클라우드 세션)

## 원칙 (사장님 지시 2026-11-03)
- 외부 키(팝빌·CODEF·은행·포트원 등)는 **나중에 관리자 앱에서 입력**한다 → 코드는 키만 넣으면 바로 동작하게 끝까지 만든다.
  키 저장 위치는 기존 관례대로 `system_config/global_apis`(관리자가 씀) → 고객앱 서버가 읽고, 화면엔 불리언만 내려준다(`/api/system/feature-toggles` 참고).
  키가 없으면 가짜 성공 금지 — `PROVIDER_NOT_CONFIGURED` 같은 코드 + 수동 대체 안내 문구.
- 작업 단위마다 커밋하고 작업 브랜치에 푸시.

## 끝난 것
| 커밋 | 내용 |
|---|---|
| f687151 | 보안 패치(Next.js 이미지 최적화 RCE 등 critical 3·high 4), 견적서·결재처리·QMS 분할, 날짜 의존 시험 5건 수리 |
| 5ac7800 | LINE200 계약서 6묶음, AGENTS.md 정정(게이트 18개·OOM 안내·규칙 로드 경로) |
| 2350b4a | LINE-B1 출하·전표·MRP·라우팅·설비PM 분할, ₩ 표기 제거 |
| aa695df | LINE-B3 MFA 복구·MFA 모달·결재 액션·회의 분할 |
| eebd9dc | LINE-B2 맞춤 대시보드·영업·가이드투어·상단바·재고탭 분할 |
| 4fd097e | 현금흐름 위젯 가짜 수치 제거, MFA /ko 고정 경로 2곳, 회의 첨부 라벨 버그 |

하네스: 실제 env 없이 확인 가능한 17/18 게이트 통과. build 는 컴파일 성공, 페이지 수집 단계에서 `FIREBASE_PRIVATE_KEY` 부재로만 멈춤(클라우드 환경 한계).

## 진행 중 (작업자 병렬)
- (완료 d703fba) LINE-B4 — QMS 검사·CAPA·회계전표 API 3개 분할 + 없는 CAPA 404·전표 catch 방어
- TI-3 — 팝빌 세금계산서 발행 흐름 연결(정발행·수정·취소·상태 동기화 cron·화면 액션). 부품은 `src/lib/finance/taxInvoice/` 에 이미 있음

## 계획서 위치 (2026-11-03 갱신)
- 고객앱 전체: `docs/plans/ROADMAP100/README.md` (0순위 돈·권한 SEC12 → 1순위 동시 실행 8개 → 2순위 → 설계 먼저 → **번역은 맨 마지막 I18N-FINAL**)
- 관리자앱: `docs/plans/ADMIN100/README.md` (**ADM-SEC1 관리자 Next RCE 긴급**)
- 미구현 모듈·결정 항목: `docs/plans/ROADMAP100/BACKLOG.md`
- 랜딩 v2: `docs/design/landing-v2/PLAN_ABC.md`
- 금고 저장소: GitHub `eorldjq2000-create/second-brain` (클라우드 세션은 이걸로 금고를 읽는다)

## 남은 것 (순서대로 — 상세는 위 계획서)
1. LINE-B5 시험 파일 6개 분할 + 200줄 기준선 0 / LINE-B6 안 쓰는 패키지 정리 (`docs/plans/LINE200/`)
2. T-7c 무역 — 신용장 등록 폼 + 메뉴/라우트 등록(`operations.ts`, `featureAccess.ts`) (REPORT_T-7a §8)
3. 은행 거래내역 자동수집 — 카드 CODEF(`src/lib/codef/*`, `src/app/api/finance/cards/codef/*`) 와 같은 틀로. 대상: `/api/finance/bank/transactions` 컬렉션
4. 홈택스 부가세 자료 자동연동 — `VatConfigCard` 의 "준비 중" 선택지 실제 연결
5. EDI 자동전송 — 현재 "포털 양식" 수동(`src/app/api/scm/edi/*`)
6. 고객 조회 포털 화면 — 서버 API(`src/app/api/portal/*`, P-1~P-8·P-12)는 완료, **고객 화면 0개**, 메뉴 `sales?tab=portal` disabled.
   설계서 원본은 사장님 PC `A:/안티그래비티/코빌원/_next/design/고객조회포털/` (저장소에 없음)
7. SEC-5 재적용 — c7604ba 에서 되돌림(운영 배포 직후 전 화면·/api/health 500).
   **유력 원인(클로드 조사 2026-11-03):** 878b1d8 이 `next.config.ts` 에 `turbopack: { root: path.resolve('..') }` 를 넣었다.
   사장님 PC 에선 상위 `코빌원/` 이 있어 문제없지만 Vercel 에선 저장소 **바깥** 폴더를 가리켜 서버 함수 파일 추적이 깨진다.
   레이아웃을 안 타는 `/api/health` 까지 500 이었다는 점이 근거(레이아웃 이동만으로는 API 가 죽지 않는다).
   **재적용 방법:** `git revert c7604ba` 후 그 한 줄을 `root: path.resolve(__dirname)`(또는 삭제)로 고친다 →
   운영 배포 전에 **Vercel 미리보기 배포에서 `/api/health` 200·`/ko/login`·`/driver` 확인** 필수. 클라우드 세션은 미리보기를 못 봐서 보류.
8. ESLint 9 + eslint-config-next 16 + react-hooks 규칙 (지금 react-hooks 규칙이 아예 없음)
9. `ERP_ROADMAP.md` 실제 기준 재집계(문서는 24% 에 멈춰 있음)

## 관리자에서 켜기만 하면 되는 것 (코드 완료)
웹훅(`customer_webhook` kill switch), 공개 API(`public_api`), 자동결제(`isAutoPayReady`), 무역서류 인식(`isTradeDocReady`)

## 작업자가 보고했지만 아직 안 고친 것
- `src/components/sales/frames/useSalesCrm.ts:118-120` — 하드코딩 "단계 변경 실패", t(`템플릿`) 호출
- `src/components/settings/mfaChallenge/useMfaChallenge.ts:174` 부근 — t(`템플릿`)
- `src/components/dashboard/InventoryTab.tsx` — totalCount·itemsPerPage props 무시
- `src/components/dashboard/custom/CustomWidgetConfigModal.tsx` — config 가 처음 한 번만 props 반영
- `src/app/[lang]/meetings/[meeting_id]/page.tsx:64,74` — 비지역화 링크·하드코딩 상태 문구
- `src/components/TopNav.tsx` Suspense fallback "로딩 중..." 하드코딩
