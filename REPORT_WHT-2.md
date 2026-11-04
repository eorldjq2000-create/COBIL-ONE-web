# REPORT WHT-2 — 원천세 신고 자료 프론트엔드 UI

## 1. 수정 및 생성 파일 목록 (owns 대조)

### owns 계약 대상:
- `src/app/[lang]/hr/withholding/**`
- `src/components/hr/withholding/**`
- `REPORT_WHT-2.md`

### 실제 생성 파일 (전체 <= 199행 준수):
- `src/components/hr/withholding/formatters.ts` (13줄) — 원화 금액(`Intl.NumberFormat('ko-KR').format`) 포맷팅 헬퍼
- `src/components/hr/withholding/UnconfirmedWarning.tsx` (50줄) — 미확정 급여 존재 시 확정 불가 및 안내 배너 컴포넌트
- `src/components/hr/withholding/SnapshotDiffWarning.tsx` (49줄) — 확정 후 급여 변동 발생 시 데이터 불일치 경고 배너
- `src/components/hr/withholding/WithholdingHeader.tsx` (86줄) — 귀속연월 선택기, 확정 상태 뱃지, 확정 버튼 및 엑셀/CSV 내보내기 헤더
- `src/components/hr/withholding/WithholdingTable.tsx` (86줄) — 국세청 서식 코드별 인원, 지급액, 소득세, 지방소득세, 세액 합계 그리드
- `src/components/hr/withholding/WithholdingDetailModal.tsx` (69줄) — `ModalPortal` 기반 소득구분별 소득자 상세 내역 드릴다운 모달
- `src/app/[lang]/hr/withholding/page.tsx` (100줄) — 원천세 신고 자료 메인 페이지 컨테이너
- `src/components/hr/withholding/withholdingComponents.test.ts` (119줄) — 헤더, 경고 배너, 테이블, 모달 컴포넌트 렌더링 단위 테스트

## 2. 검증 (verify) 실제 실행 결과 및 종료 코드

### 1) 단위 테스트 (Vitest)
```bash
npx.cmd vitest run src/components/hr/withholding
```
- 결과: **1 passed (1), 5 tests passed (5)**
- 종료 코드: `0`

### 2) ESLint 검사
```bash
npx.cmd eslint --ext .ts,.tsx --max-warnings 0 "src/app/[lang]/hr/withholding" src/components/hr/withholding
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

1. **귀속연월 탐색 및 액션 헤더 (`WithholdingHeader.tsx`)**:
   - 귀속연월 선택(`YYYY-MM`) 및 확정 상태(`미확정` / `확정 완료`)를 시각적으로 명확히 표시.
   - 미확정 급여가 존재하는 경우 확정 버튼을 자동으로 `disabled` 처리하고 툴팁 안내.
   - `Excel 다운로드` 및 `CSV 다운로드` 원클릭 내보내기 버튼 제공.
2. **미확정 급여 경고 시스템 (`UnconfirmedWarning.tsx`)**:
   - 해당 귀속월 급여 중 `CONFIRMED` 상태가 아닌 급여 내역이 있을 경우 상단에 주황색 경고 배너 렌더링.
   - 세무 신고 누락 및 왜곡을 방지하기 위해 모든 급여가 지급 확정된 후에만 원천세 스냅샷을 확정하도록 강제.
3. **확정 후 변동 감지 경고 시스템 (`SnapshotDiffWarning.tsx`)**:
   - 이미 세무 확정된 월의 급여가 사후 수정/삭제되거나 소급분 급여가 추가된 경우 빨간색 경고 배너를 즉시 표출.
   - 세무 대리인 또는 국세청 홈택스 신고 데이터와의 불일치를 사전에 방지.
4. **국세청 표준 서식 테이블 (`WithholdingTable.tsx`)**:
   - 소득구분(`근로소득`, `퇴직소득`, `사업소득` 등)과 국세청 서식 코드(`A01`, `A02`, `A04`, `A20`, `A25`), 인원수, 총지급액, 소득세, 지방소득세, 납부세액 합계 컬럼 구성.
   - 하단에 전체 소득 합계 행을 명확히 집계.
   - 각 행 클릭 시 해당 소득군에 속한 개인별 상세 내역을 확인할 수 있는 상세 버튼 제공.
5. **소득자 상세 내역 드릴다운 모달 (`WithholdingDetailModal.tsx`)**:
   - `ModalPortal`을 적용하여 포털 기반으로 렌더링.
   - 서식 코드별 대상 소득자의 성명, 주민등록번호(또는 식별번호), 총지급액, 소득세, 지방소득세를 테이블로 열람 가능.

## 4. 미수행 항목 및 범위 밖 사항
- 없음. WHT-2 명세의 모든 UI 컴포넌트 및 페이지가 구현되었습니다.
- 메뉴 등록(`src/data/erpModules/`) 및 번역 사전(`src/locales/ko.json`)은 전역 격리 규칙에 따라 직접 수정하지 않고 최종 완료 메시지에 추가 요청 항목으로 보고합니다.
