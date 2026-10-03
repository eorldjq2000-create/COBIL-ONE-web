# PRD — 첫 설정 마법사 (온보딩 v1)

> 설계 폴더: `docs/design/onboarding/` (PRD · SPEC · FLOW · WIREFRAME). 코드 근거는 `파일:행`(경로는 `src/` 기준, 2026-10-03 조사, 코드 수정 없음).
> 판정 기준(사장님 취지): 흩어진 개별 도구를 쓰던 회사가 "필요한 것만 저렴하게" 옮겨 온다 — **가입 첫날 장벽이 낮아야 한다.** 대표 모듈 하나만 사도 단독 완결. 외부 API 없음.
> 대상 산출물: 대시보드 상단 "첫 설정" 진행 카드, `GET/POST /api/companies/onboarding`, 회사 문서 필드 `onboarding`.

## 1. 문제

- 가입(`app/api/auth/register-master/route.ts:34-135`)하면 회사 문서·master 계정만 생기고 **빈 시스템**이 열린다. 다음에 무엇을 할지 알려 주는 곳이 없다. 대시보드가 비어 있을 때 보이는 것은 창고 하나짜리 안내 `FirstDataEmptyState`(`app/[lang]/dashboard/components/DashboardContent.tsx:120-121`)와 localStorage 기반 투어 팝업(`components/common/WelcomeTourPrompt.tsx:11,19`)뿐이다.
- 이관 기능은 이미 만들어 두었지만 **각각 다른 화면 깊숙이 숨어 있다**: 회사 문서 정보(설정 > 워크스페이스, `app/[lang]/settings/components/SettingsPageContent.tsx:56`), 품목 엑셀(창고 상세 헤더 `components/inventory/WarehouseHeader.tsx:166`), 직원 초대(인사 > 직원 `components/StaffManagement.tsx:190`), 기초잔액(분개장 툴바 `JournalEntryToolbar.tsx:57-61`). 첫날 이걸 다 찾아 헤매면 엑셀로 돌아간다.
- 기존 투어는 "화면 소개"이고 **내 데이터를 넣는 길**이 아니다(`CustomDashboardTab.tsx:38-61`).

## 2. 사용자

| 사용자 | 하는 일 |
|---|---|
| 회사 관리자(`role` master·admin) | 카드에서 단계 이동·완료 표시·건너뛰기·닫기 |
| 직원 계정 | 카드를 보지 않는다(서버 403, 클라이언트는 호출 자체를 안 함) |
| 개인용 창고(`role:'personal'`, `create-personal/route.ts:82`) | 대상 아님(회사 문서·직원·회계 단계가 맞지 않음) |

## 3. 목표

1. **구독한 모듈에 맞는 단계만** 보인다. 모듈 하나만 산 회사는 그 모듈 단계 + 공통 1단계만 본다.
2. **새 기능 최소**: 모든 단계는 이미 있는 화면·API 로 연결(링크). 새로 만드는 것은 진행 상태 저장·카드·완료 감지뿐.
3. **전부 건너뛸 수 있다.** 어떤 단계도 다른 화면을 막지 않는다.
4. **완료는 데이터로 감지**한다(엑셀로 넣든 손으로 넣든). 감지 불가한 단계(결재선)만 수동 "완료 표시".
5. **회사 코드는 토큰에서만**, master/admin 만. 새 컬렉션 없음.

## 4. 범위 밖 (v1)

- **데모 데이터 시딩**(§6 결정 카드에서 배제). **거래처 엑셀 일괄 등록**: 저장소에 없음(`app/api/scm/clients/route.ts` 는 POST 단건뿐) → 단건 등록 화면으로 연결, 엑셀은 별도 작업.
- 단계별 인앱 튜토리얼·툴팁, 이메일 알림, 완료 축하 화면, 체험 종료 안내.
- 영업·생산 단독 구독사의 창고·품목 단계(§6 다음 확인 1).
- 투어(`GuideTourContext`) 재작성. 카드에 기존 "1분 투어" 버튼 하나만 연결한다.

## 5. 성공 기준

- 가입 직후 master 가 대시보드를 열면 카드에 "남은 단계 4" 같은 숫자와 첫 단계 버튼이 보인다(체험 중 = 공통 + 기본 모듈 단계).
- 품목을 엑셀로 올리고 돌아오면 별도 조작 없이 해당 단계가 완료로 바뀐다.
- 직원 계정·타 회사 토큰으로 호출하면 403, 어떤 문서도 쓰이지 않는다.
- 이미 창고·품목·거래처가 있는 기존 회사는 해당 단계가 처음부터 완료이며 오래된 회사(60일 초과)에는 카드가 뜨지 않는다.
- 구독이 바뀌면(모듈 추가·해지) 다음 조회에 단계 목록이 바뀌고, 이전에 누른 완료·건너뛰기 기록은 유지된다.

## 6. 결정 카드

- **결정**: 진행 상태는 `Companies/{cc}` 문서의 `onboarding` 필드(`step_done`·`step_skipped`·`dismissed_at`·`reopened_at`)에 서버 API 로만 쓴다. **단계 표시는 저장하지 않고 조회 때마다 계산**(구독 + 완료 감지)한다. 데모 시딩은 v1 에 넣지 않고, 기존 1분 투어를 "둘러보기"로 쓴다.
- **이유**: (a) 단계 목록을 저장하면 구독 변경 때마다 동기화 코드가 필요하다 — 계산하면 `activeModules` 하나가 단일 진실이다(`lib/moduleEntitlement.ts:30`). (b) 완료를 사용자가 눌러야 하면 엑셀로 올리고도 카드가 남는다. (c) **seed-demo 는 운영 데이터와 섞인다**: 품목을 회사 루트 `Items` 에 써서(`app/api/companies/seed-demo/route.ts:88`) 재고 화면이 읽는 `Lists/{창고}/Items`(`services/inventory/excelImportCommit.ts:60`)에 나타나지 않는 고아 데이터가 되고, 수주는 상태 `CONFIRMED`·고객명 문자열로 영업 목록·지표를 오염시키며(`:105-118`), 표식 `is_sample` 을 읽는 코드와 삭제 API 가 없고(저장소 grep 0건), 호출하는 화면도 없다. 첫날 깨끗한 데이터가 "이관" 취지다. (d) 완료 상태를 별도 컬렉션에 두면 규칙·인덱스 배포가 필요하다 — 회사 문서 필드는 서버(admin SDK)가 그냥 쓴다.
- **제약**: Firestore 규칙 배포는 사장님 몫 → 규칙 변경 없이 동작(회사 문서는 서버만 쓴다, 클라이언트 쓰기는 `firestore.rules:5-9` 로 막힘). `/api/companies` 는 모듈 게이트 면제(`lib/subscription/apiModuleGate.ts:14`)라 구독이 끊겨도 호출되므로 서버가 직접 구독을 계산한다. 화면 날짜 표시 없음(저장은 ISO UTC). 외부 API 없음. 파일 200줄 이내, 문구 `t()` 4개 로케일.
- **다음 확인**: (1) **영업·생산 단독 구독사**: 창고·거래처 화면이 `SubscriptionGuard moduleId="core"` 로 막혀 있고(`app/[lang]/warehouse/[[...slug]]/page.tsx:19-25`) 품목 API 도 core 전용(`apiModuleGate.ts:38`) → "대표 모듈 하나로 단독 완결"이 영업 출하(창고 필요, `components/sales/frames/SalesShipmentFrame.tsx:24`)에서 깨진다. 창고 화면을 영업에도 열지 사장님 결정 필요. (2) 체험 중 노출 범위(공통+core 만으로 시작, 다른 단계는 구독 후) 타당성. (3) 60일 노출 창(`ONBOARDING_WINDOW_DAYS`) 값. (4) 거래처 엑셀 일괄 등록을 후속으로 할지. (5) 결재선 단계에 `?tab=forms` 딥링크 1줄 추가 여부(현재 `ApprovalClientWrapper.tsx:38-43` 은 mine/pending 만).
