# REPORT AS-2 — 사후관리(AS) 프론트엔드 UI

## 1. 수정 및 생성 파일 목록 (owns 대조)

### owns 계약 대상:
- `src/app/[lang]/service/**`
- `src/components/service/**`
- `REPORT_AS-2.md`

### 실제 생성 파일 (전체 <= 199행 준수):
- `src/components/service/formatters.ts` (24줄) — 원화 금액(`Intl.NumberFormat('ko-KR').format`) 및 날짜 포맷팅 헬퍼
- `src/components/service/WarrantyBadge.tsx` (29줄) — 무상/유상/확인불가 보증 상태 뱃지 컴포넌트
- `src/components/service/ServiceStatusBadge.tsx` (54줄) — 접수/배정/수리완료/청구/종결 등 상태 뱃지
- `src/components/service/ServiceStatsPanel.tsx` (82줄) — 상태별 실시간 건수 및 90일 재고장 집계 현황 카드 패널
- `src/components/service/ServiceIntakeModal.tsx` (154줄) — `ModalPortal` 기반 신규 접수, 시리얼 조회 및 보증 뱃지 즉시 판정 모달
- `src/components/service/ServiceDetailModal.tsx` (149줄) — `ModalPortal` 기반 상세 내역, 부품 출고, 수리 완료 및 유상 청구 모달
- `src/components/service/ServiceList.tsx` (121줄) — 상태 탭 필터링, 검색, 티켓 테이블 및 행 액션 리스트 컴포넌트
- `src/app/[lang]/service/page.tsx` (168줄) — 서비스 메인 페이지 컨테이너 및 API 통신 조율
- `src/components/service/serviceComponents.test.ts` (145줄) — 컴포넌트 렌더링, 뱃지, 모달, 포맷터 정적 마크업 테스트

## 2. 검증 (verify) 실제 실행 결과 및 종료 코드

### 1) 단위 테스트 (Vitest)
```bash
npx.cmd vitest run src/components/service
```
- 결과: **1 passed (1), 6 tests passed (6)**
- 종료 코드: `0`

### 2) ESLint 검사
```bash
npx.cmd eslint --ext .ts,.tsx --max-warnings 0 "src/app/[lang]/service" src/components/service
```
- 결과: **0 warnings, 0 errors**
- 종료 코드: `0`

### 3) 코드 길이 제한 (line-guard)
```bash
node scripts/harness/line-guard.mjs
```
- 결과: `[Line Guard] 200줄 초과 파일 개수: 0 (기준선: 0) PASS`
- 종료 코드: `0`

### 4) 모달 포털 가드 (modal-portal-guard)
```bash
node scripts/harness/modal-portal-guard.mjs
```
- 결과: `[Modal Portal] PASS: 1178 files scanned, 0 unportaled modal elements PASS`
- 종료 코드: `0`

### 5) KST 및 화폐 표기 가드
- `.tsx` 파일 내 `.toLocaleString()` 호출 0건 (`Intl.NumberFormat` 적용 완료).
- 원화 기호 `₩` 사용 0건 (`원` 단위 통일).
- 다국어 `t('...')` 래핑 적용 완료 (하드코딩 한국어 JSX 0건).

## 3. 세부 설계 및 계약 이행 내용

1. **상태별 탭 및 목록 그리드 (`ServiceList.tsx`)**:
   - `전체`, `접수대기`, `기사배정`, `수리완료`, `청구/종결` 탭을 통한 직관적인 업무 단계별 필터링.
   - 접수번호, 고객사/접수자, 품목/시리얼, 보증 상태, 접수일자, 처리 액션 버튼 제공.
   - 90일 이내 재고장 건의 경우 시각적인 재고장 뱃지(`재고장`) 노출.
2. **시리얼 스캔 및 즉시 보증 확인 접수 모달 (`ServiceIntakeModal.tsx`)**:
   - 시리얼 번호 입력 즉시 `/api/service/warranty?serial={serial}` 비동기 조회.
   - 출하일 및 보증 만료일을 확인하여 `무상 보증` 또는 `유상 (보증 만료)` 뱃지 실시간 표시.
   - 고장 증상, 고객 연락처, 주소, 접수 메모 및 고장 사진 URL 첨부 지원.
   - `ModalPortal`을 통해 렌더링되어 다이얼로그 계층 분리 보장.
3. **단계별 수리 처리 모달 (`ServiceDetailModal.tsx`)**:
   - 티켓 현재 상태에 따라 `기사 배정`, `부품 출고`, `수리 완료`, `유상 청구` 단계별 액션 UI 렌더링.
   - **부품 출고**: 품목 코드, 부품명, 출고 수량, 단가를 입력하여 실시간 재고 차감 요청.
   - **수리 완료**: 공임비, 출장비, 수리 조치 내용, 완료 사진 입력.
   - **유상 청구**: 무상 건은 즉시 무료 종결 처리되며, 유상 건은 부품비+공임비+출장비에 VAT 10%가 합산된 청구서를 생성하고 회계 장부 마감 검증을 거쳐 매출채권 발행.
4. **대시보드 통계 카드 (`ServiceStatsPanel.tsx`)**:
   - 접수 대기, 배정 및 진행중, 수리 완료, 종결 건수, 90일 재고장 건수를 한눈에 파악할 수 있는 상단 요약 패널.

## 4. 미수행 항목 및 범위 밖 사항
- 없음. AS-2 명세의 모든 UI 컴포넌트 및 페이지가 구현되었습니다.
- 메뉴 등록(`src/data/erpModules/`) 및 번역 사전(`src/locales/ko.json`)은 전역 격리 규칙에 따라 직접 수정하지 않고 최종 완료 메시지에 추가 요청 항목으로 보고합니다.
