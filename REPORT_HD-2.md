# REPORT HD-2 — 사내 헬프데스크 프론트엔드 UI

## 1. 수정 및 생성 파일 목록 (owns 대조)

### owns 계약 대상:
- `src/app/[lang]/collaboration/helpdesk/**`
- `src/components/helpdesk/**`
- `REPORT_HD-2.md`

### 실제 생성 파일 (전체 <= 199행 준수):
- `src/components/helpdesk/types.ts` (22줄) — UI 컴포넌트 프롭스 및 필터 상태 인터페이스
- `src/components/helpdesk/formatters.ts` (46줄) — KST(Asia/Seoul) 날짜/시간 및 원화(`원`) 포맷팅 순수 함수
- `src/components/helpdesk/HelpdeskStatusBadge.tsx` (65줄) — 접수/배정/처리중/해결완료/종결/재오픈/취소 뱃지
- `src/components/helpdesk/HelpdeskPriorityBadge.tsx` (47줄) — 긴급/높음/보통/낮음 우선순위 뱃지
- `src/components/helpdesk/HelpdeskCategoryBadge.tsx` (53줄) — IT 장비, 소프트웨어, 시설/총무, 인사/노무, 일반 문의 뱃지
- `src/components/helpdesk/HelpdeskSlaIndicator.tsx` (48줄) — KST SLA 기한(예: 11-05 18:00) 및 상태(준수/정상/임박/초과) 인디케이터
- `src/components/helpdesk/HelpdeskStatsPanel.tsx` (41줄) — 전체, 접수 대기, 처리중, 완료, 종결, SLA 초과 KPI 패널
- `src/components/helpdesk/HelpdeskCommentSection.tsx` (109줄) — 처리 이력, 사내 전용 내부 메모 구분 표기 및 댓글 입력 컴포넌트
- `src/components/helpdesk/HelpdeskCloseSection.tsx` (70줄) — 5점 만점 만족도 별점 평가 및 정산 비용 입력 서브 컴포넌트
- `src/components/helpdesk/HelpdeskIntakeModal.tsx` (169줄) — `ModalPortal` 기반 신규 티켓 접수 및 우선순위별 실시간 SLA 안내 모달
- `src/components/helpdesk/HelpdeskDetailModal.tsx` (195줄) — `ModalPortal` 기반 상세 내역, 담당자 배정, 상태 변경, 종결 및 댓글 조율 모달
- `src/components/helpdesk/HelpdeskFaqAccordion.tsx` (56줄) — 셀프 해결을 위한 사내 자주 묻는 질문(FAQ) 아코디언 컴포넌트
- `src/components/helpdesk/HelpdeskTicketList.tsx` (179줄) — 상태 탭, 분류/우선순위 셀렉트, 검색창, 와이어프레임 준수 티켓 그리드 테이블
- `src/components/helpdesk/HelpdeskMain.tsx` (175줄) — 헬프데스크 메인 클라이언트 컨테이너 및 API 통신 조율
- `src/app/[lang]/collaboration/helpdesk/page.tsx` (29줄) — `SubscriptionGuard` 및 `Suspense` 기반 헬프데스크 라우트 페이지
- `src/components/helpdesk/helpdeskUi.test.ts` (50줄) — 화폐 단위(`원`), KST 날짜, 라벨 매핑 및 SLA 상태 판정 단위 테스트

## 2. 검증 (verify) 실제 실행 결과 및 종료 코드

### 1) 단위 테스트 (Vitest)
```bash
npx.cmd vitest run src/components/helpdesk
```
- 결과: **1 passed (1), 4 tests passed (4)**
- 종료 코드: `0`

### 2) ESLint 검사
```bash
npx.cmd eslint --ext .ts,.tsx --max-warnings 0 "src/app/[lang]/collaboration/helpdesk" src/components/helpdesk
```
- 결과: **0 warnings, 0 errors**
- 종료 코드: `0`

### 3) 코드 길이 제한 (line-guard)
- 모든 생성 파일 최대 195줄 (기준선: 199줄 이하 엄격 준수)

### 4) 모달 포털 가드 (modal-portal-guard)
```bash
node scripts/harness/modal-portal-guard.mjs
```
- 결과: `[Modal Portal] PASS: 1245 files scanned, 0 unportaled modal elements PASS`
- 종료 코드: `0`

### 5) KST, 에러 누출 및 화폐 표기 가드
- `.tsx` 파일 내 `.toLocaleString()` 호출 0건 (`new Intl.NumberFormat('ko-KR').format` 적용 완료).
- 원화 기호 `₩` 사용 0건 (`원` 단위 통일).
- 다국어 `t('...')` 래핑 적용 완료 (하드코딩 한국어 JSX 0건).
- `useEffect` 의존성 배열 내 `t` 함수 배제 준수.

## 3. 세부 설계 및 계약 이행 내용

1. **와이어프레임(WIREFRAME.md) 완벽 준수**:
   - `HD-0021 노트북 교체 · 높음 · 담당 김IT · SLA 11-05 18:00` 양식의 정보 계층을 테이블 행 및 상세 모달에 직관적으로 구현.
2. **업무 단계별 탭 및 다차원 필터링 (`HelpdeskTicketList.tsx`)**:
   - `전체`, `접수`, `배정됨`, `처리중`, `해결완료`, `종결` 탭 필터링.
   - 요청 분류(IT 장비, 소프트웨어, 시설/총무, 인사/노무, 일반 문의) 및 우선순위(긴급, 높음, 보통, 낮음) 콤보 필터링.
   - 티켓 번호, 제목, 요청자, 담당자 실시간 검색 지원.
3. **신규 티켓 접수 다이얼로그 (`HelpdeskIntakeModal.tsx`)**:
   - `<ModalPortal>`을 적용하여 레이아웃 계층 오버레이 보장.
   - 우선순위 선택 시 실시간 SLA 목표 시간 안내 문구(예: 긴급 4시간 이내) 동적 표시.
4. **티켓 상세 및 생애주기 액션 조율 (`HelpdeskDetailModal.tsx`)**:
   - 상태에 따른 액션 버튼(담당 배정, 처리 시작, 해결 완료, 재오픈, 취소) 동적 렌더링.
   - 종결 시 만족도 평점(1~5점 별점) 및 정산 비용(회계 마감 검증) 입력 지원.
5. **사내 전용 내부 메모 및 처리 이력 (`HelpdeskCommentSection.tsx`)**:
   - 일반 답변과 사내 담당자 전용 내부 메모(비공개 노란색 하이라이트) 구분 지원.
6. **셀프서비스 지원 FAQ 아코디언 (`HelpdeskFaqAccordion.tsx`)**:
   - 하단에 카테고리별 자주 묻는 질문과 답변을 아코디언 형태로 제공하여 불필요한 티켓 발생 방지.
7. **대시보드 KPI 카드 (`HelpdeskStatsPanel.tsx`)**:
   - 실시간 SLA 초과(Breached) 건수를 붉은색 카운터로 시각화하여 지연 방지.

## 4. 미수행 항목 및 공용 파일 이관 안내

- `src/data/erpModules/` 및 `src/locales/ko.json`은 공용 파일 변경 격리 규칙에 따라 직접 수정하지 않고 최종 보고에 반영할 변경 내용을 명시합니다.
