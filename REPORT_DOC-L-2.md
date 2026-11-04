# REPORT DOC-L-2 — 사내 문서함 화면

## 1. 수정 및 생성 파일 목록 (owns 대조)

### owns 계약 대상:
- `src/app/[lang]/collaboration/documents/**`
- `src/components/docs/**`
- `REPORT_DOC-L-2.md`

### 실제 생성 파일:
- `src/components/docs/docUiTypes.ts` (29줄) — UI 상태 인터페이스 및 `formatBytes` 포매터
- `src/components/docs/DocFeatureOffState.tsx` (20줄) — 기능 플래그 off 시 안내 카드 컴포넌트
- `src/components/docs/DocEmptyState.tsx` (31줄) — 빈 폴더 안내 및 올리기 바로가기 컴포넌트
- `src/components/docs/DocQuotaBar.tsx` (45줄) — 5GB 스토리지 용량 프로그레스 바 및 저장소 미연결 경고 배너
- `src/components/docs/DocFolderTree.tsx` (92줄) — 3단 계층 폴더 트리, 잠금 아이콘, 접기/펼치기 제어
- `src/components/docs/DocList.tsx` (166줄) — 문서 테이블, 파일/연결 아이콘, KST 수정일, ⋯ 작업 드롭다운
- `src/components/docs/DocUploadModal.tsx` (145줄) — `<ModalPortal>` 기반 파일 선택, R2 직접 PUT 및 commit 모달
- `src/components/docs/DocNewFolderModal.tsx` (178줄) — `<ModalPortal>` 기반 새 폴더 및 접근권한 설정 모달
- `src/components/docs/DocVersionModal.tsx` (102줄) — `<ModalPortal>` 기반 버전 이력 조회 및 버전별 다운로드 모달
- `src/components/docs/DocLinkModal.tsx` (168줄) — `<ModalPortal>` 기반 전자결재/무역 서류 참조 연결 모달
- `src/components/docs/DocEditModal.tsx` (142줄) — `<ModalPortal>` 기반 문서 정보 수정 및 Legal Hold 모달
- `src/components/docs/DocModals.tsx` (78줄) — 활성 모달 렌더링 디스패처
- `src/components/docs/useDocLibrary.ts` (156줄) — 사내 문서함 데이터 패칭 및 상태 관리 커스텀 훅
- `src/components/docs/DocLibraryMain.tsx` (160줄) — 데스크톱 2열(트리/목록) 및 모바일 반응형 메인 컨테이너
- `src/app/[lang]/collaboration/documents/page.tsx` (22줄) — `SubscriptionGuard` 및 `Suspense` 적용 라우트 페이지
- `src/components/docs/docUi.test.ts` (82줄) — UI 상태(빈 폴더, 플래그 off, 저장소 미연결, 폴더 트리) 렌더링 시험 (5개)

## 2. 검증 (verify) 실제 실행 결과 및 종료 코드

### 1) 단위 시험 (Vitest)
```bash
npx.cmd vitest run src/components/docs
```
- 결과: **1 passed (1), 5 tests passed (5)**
- 전체 통과: `src/lib/docs`, `src/app/api/docs`, `src/components/docs` 총 27개 시험 전부 통과
- 종료 코드: `0`

### 2) ESLint 검사
```bash
npx.cmd eslint --ext .ts,.tsx --max-warnings 0 "src/app/[lang]/collaboration/documents" src/components/docs
```
- 결과: **0 warnings, 0 errors**
- 종료 코드: `0`

### 3) 모달 포탈 가드 (modal-portal-guard)
```bash
node scripts/harness/modal-portal-guard.mjs
```
- 결과: `[Modal Portal] PASS: 1178 files scanned, 0 unportaled modal elements`
- 종료 코드: `0`

### 4) KST 가드 (kst-guard)
```bash
node scripts/harness/kst-guard.mjs
```
- 결과: `PASS: KST 래칫 기준선 검사를 통과했습니다.` (`.toLocaleString()` 미사용, `Intl.NumberFormat` 적용)
- 종료 코드: `0`

### 5) 라인수 가드 (wc -l <= 199)
- 생성된 16개 모든 UI/컴포넌트 파일이 199줄 이하 (최대 파일: 178줄)

## 3. 미완료 항목
- 없음 (FLOW, WIREFRAME, SPEC §5 모든 화면 및 모달 구현 완료).

## 4. `src/data/erpModules/` 메뉴 등록 요청

`src/data/erpModules/**`는 owns 계약 외 파일이므로 직접 수정하지 않고 아래 추가 내역을 보고합니다.

### 1) `src/data/erpModules/business.ts`
`collaboration` 모듈의 하위 메뉴 항목에 `documents` 항목 추가:
```ts
{
  key: "documents",
  href: "/collaboration/documents",
  label: t('sub.collaboration.documents') || t('사내 문서함') || '사내 문서함'
}
```

### 2) `src/data/erpModules/categories.ts`
`cat-collab` 카테고리 항목에 `['collaboration', 'documents']` 튜플 추가.

## 5. `src/locales/ko.json` 등록 요청 한국어 번역 키 목록 (73개)

모든 사용자 화면 문구는 `t('...')`로 감싸졌으며, `ko.json` 추가용 키 목록은 아래와 같습니다:
```json
{
  "(최상위)": "(최상위)",
  "50MB 이하 · PDF/이미지/오피스/한글": "50MB 이하 · PDF/이미지/오피스/한글",
  "AI 문서 검색에 포함(준비 중)": "AI 문서 검색에 포함(준비 중)",
  "결재 문서 ID": "결재 문서 ID",
  "관리자 UID (쉼표로 구분)": "관리자 UID (쉼표로 구분)",
  "기존 문서 연결": "기존 문서 연결",
  "내려받기": "내려받기",
  "동일한 상위 폴더 내에 이미 같은 이름의 폴더가 있습니다.": "동일한 상위 폴더 내에 이미 같은 이름의 폴더가 있습니다.",
  "만들기": "만들기",
  "무역 서류 ID": "무역 서류 ID",
  "문서 목록을 불러오는 중...": "문서 목록을 불러오는 중...",
  "문서 연결": "문서 연결",
  "문서 연결에 실패했습니다.": "문서 연결에 실패했습니다.",
  "문서 올리기": "문서 올리기",
  "문서 정보 수정": "문서 정보 수정",
  "문서가 없습니다": "문서가 없습니다",
  "문서함 로딩 중...": "문서함 로딩 중...",
  "문서함은 준비 중입니다. 지금은 결재 첨부로 보관해 주세요.": "문서함은 준비 중입니다. 지금은 결재 첨부로 보관해 주세요.",
  "버전 기록": "버전 기록",
  "법적 보존 (Legal Hold) 설정 — 삭제 및 보관 금지": "법적 보존 (Legal Hold) 설정 — 삭제 및 보관 금지",
  "보관됨": "보관됨",
  "보존": "보존",
  "보존 기한 (선택)": "보존 기한 (선택)",
  "복구": "복구",
  "부서명 (쉼표로 구분)": "부서명 (쉼표로 구분)",
  "비워두면 원본 제목 자동 적용": "비워두면 원본 제목 자동 적용",
  "사내 규정·계약서·양식 및 결재·무역 서류 중앙 보관": "사내 규정·계약서·양식 및 결재·무역 서류 중앙 보관",
  "사내 문서함": "사내 문서함",
  "사용자 UID (쉼표로 구분)": "사용자 UID (쉼표로 구분)",
  "삭제됨": "삭제됨",
  "상위 폴더": "상위 폴더",
  "새 버전 올리기": "새 버전 올리기",
  "새 폴더": "새 폴더",
  "수정 중 오류가 발생했습니다.": "수정 중 오류가 발생했습니다.",
  "수정일": "수정일",
  "쉼표(,)로 구분": "쉼표(,)로 구분",
  "업로드 중 오류가 발생했습니다.": "업로드 중 오류가 발생했습니다.",
  "업로드 중...": "업로드 중...",
  "연결 대상 종류": "연결 대상 종류",
  "연결 중 오류가 발생했습니다.": "연결 중 오류가 발생했습니다.",
  "연결된 문서는 사내 문서함에 복사되지 않으며, 열람 시마다 원본 문서의 권한을 확인합니다.": "연결된 문서는 사내 문서함에 복사되지 않으며, 열람 시마다 원본 문서의 권한을 확인합니다.",
  "열람 권한": "열람 권한",
  "예: app-2026-001": "예: app-2026-001",
  "예: trade-doc-123": "예: trade-doc-123",
  "올린 사람": "올린 사람",
  "원본 문서를 열람할 권한이 없습니다.": "원본 문서를 열람할 권한이 없습니다.",
  "원본 문서를 찾을 수 없습니다. 문서 번호를 확인해 주세요.": "원본 문서를 찾을 수 없습니다. 문서 번호를 확인해 주세요.",
  "이미 해당 폴더에 연결된 문서입니다.": "이미 해당 폴더에 연결된 문서입니다.",
  "저장 용량": "저장 용량",
  "전 직원": "전 직원",
  "전자결재 첨부": "전자결재 첨부",
  "전체 문서": "전체 문서",
  "정보 수정": "정보 수정",
  "제목·태그 검색 (2자 이상)": "제목·태그 검색 (2자 이상)",
  "제한된 폴더": "제한된 폴더",
  "지원되지 않는 파일 형식입니다.": "지원되지 않는 파일 형식입니다.",
  "지정 부서/사용자": "지정 부서/사용자",
  "최신": "최신",
  "태그": "태그",
  "팀장 이상": "팀장 이상",
  "파일": "파일",
  "파일 저장소가 아직 연결되지 않았습니다. 관리자에게 문의하세요.": "파일 저장소가 아직 연결되지 않았습니다. 관리자에게 문의하세요.",
  "파일 크기가 50MB를 초과했습니다.": "파일 크기가 50MB를 초과했습니다.",
  "폴더": "폴더",
  "폴더 관리자": "폴더 관리자",
  "폴더 생성 중 오류가 발생했습니다.": "폴더 생성 중 오류가 발생했습니다.",
  "폴더 생성에 실패했습니다.": "폴더 생성에 실패했습니다.",
  "폴더 추가": "폴더 추가",
  "폴더 탐색": "폴더 탐색",
  "표시 제목 (선택)": "표시 제목 (선택)",
  "하위 폴더의 권한은 상위 폴더보다 넓게 설정할 수 없습니다.": "하위 폴더의 권한은 상위 폴더보다 넓게 설정할 수 없습니다.",
  "허용 부서": "허용 부서",
  "허용 사용자": "허용 사용자"
}
```
