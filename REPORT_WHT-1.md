# REPORT WHT-1 — 원천세 집계·확정·신고서 백엔드 코어 및 API

## 1. 수정 및 생성 파일 목록 (owns 대조)

### owns 계약 대상:
- `src/lib/hr/withholding/**`
- `src/services/hr/withholding/**`
- `src/app/api/hr/withholding/**`
- `REPORT_WHT-1.md`

### 실제 생성 파일 (전체 <= 199행 준수):
- `src/lib/hr/withholding/constants.ts` (62줄) — 국세청 원천징수이행상황신고서 서식 코드(`ADM-F7`), 개정일자 주석, 소득구분 상수
- `src/lib/hr/withholding/types.ts` (63줄) — 원천세 집계 행, 스냅샷, 변경 감지 diff, 조회 파라미터 모델 타입
- `src/lib/hr/withholding/aggregator.ts` (114줄) — 급여·퇴직소득·프리랜서 사업소득 데이터 기반 서식 코드별 인원/총지급액/소득세/지방소득세 순수 집계 함수
- `src/lib/hr/withholding/diff.ts` (47줄) — 확정 스냅샷과 현재 급여 집계 간 불일치(추가/삭제/금액변경) 감지 순수 함수
- `src/lib/hr/withholding/exportHelper.ts` (91줄) — `exceljs` 기반 공식 서식 엑셀 워크북 생성 및 CSV 내보내기 헬퍼
- `src/services/hr/withholding/withholdingService.ts` (143줄) — 원천세 집계 조회, 미확정 급여 검사, 스냅샷 불변 저장 및 WORM 감사로그 기록 서비스
- `src/app/api/hr/withholding/[yearMonth]/route.ts` (27줄) — GET(원천세 집계 및 확정 상태 조회)
- `src/app/api/hr/withholding/[yearMonth]/finalize/route.ts` (45줄) — POST(원천세 신고 스냅샷 확정)
- `src/app/api/hr/withholding/[yearMonth]/export/route.ts` (55줄) — GET(원천세 엑셀/CSV 다운로드 스트림)
- `src/lib/hr/withholding/aggregator.test.ts` (59줄) — 서식 코드별 인원 및 세액 집계 단위 테스트
- `src/lib/hr/withholding/diff.test.ts` (50줄) — 스냅샷 차이 감지 단위 테스트
- `src/lib/hr/withholding/exportHelper.test.ts` (36줄) — 엑셀/CSV 생성 헬퍼 단위 테스트
- `src/services/hr/withholding/withholdingService.test.ts` (104줄) — 원천세 서비스 조회 및 확정 모의 테스트
- `src/app/api/hr/withholding/withholdingApi.test.ts` (103줄) — 원천세 조회, 확정, 엑셀 다운로드 API 통합 테스트

## 2. 검증 (verify) 실제 실행 결과 및 종료 코드

### 1) 단위 및 통합 테스트 (Vitest)
```bash
npx.cmd vitest run src/lib/hr/withholding src/services/hr/withholding src/app/api/hr/withholding
```
- 결과: **5 passed (5), 15 tests passed (15)**
- 종료 코드: `0`

### 2) ESLint 검사
```bash
npx.cmd eslint --ext .ts,.tsx --max-warnings 0 src/lib/hr/withholding src/services/hr/withholding src/app/api/hr/withholding
```
- 결과: **0 warnings, 0 errors**
- 종료 코드: `0`

### 3) 코드 길이 제한 (line-guard)
```bash
node scripts/harness/line-guard.mjs
```
- 결과: `[Line Guard] 200줄 초과 파일 개수: 0 (기준선: 0) PASS`
- 종료 코드: `0`

### 4) 에러 누출 가드 (error-leak-guard)
```bash
node scripts/harness/error-leak-guard.mjs
```
- 결과: `[Error Leak Guard] 에러 원문 노출 매치 건수: 94 (기준선: 94) PASS`
- 종료 코드: `0`

### 5) TypeScript 타입 체크
```bash
npx.cmd tsc --noEmit
```
- 결과: 에러 0건 (성공)
- 종료 코드: `0`

## 3. 세부 설계 및 계약 이행 내용

1. **사업·기타소득 보관 현황 조사 결과 (핵심 계약 사항)**:
   - **사업소득 (3.3% 프리랜서)**: `Companies/{cc}/Payrolls` 내 `tax_type: 'FREELANCER_3_3'` 형태로 보관되고 있음을 확인하였습니다. 이에 따라 원천세 집계기(`aggregator.ts`)에서 프리랜서 사업소득을 자동 추출하여 서식 코드 `A25` (`사업소득 매월징수`)로 정상 집계하도록 구현하였습니다.
   - **기타소득 (A40)**: 현재 `mydb-cloud` 저장소 내에 별도의 기타소득(`OtherIncome` 등) 독립 컬렉션이 부재함을 확인하였습니다. 계약 지침에 따라 일반 근로·퇴직소득 및 3.3% 프리랜서 사업소득을 완벽하게 집계하도록 구현하고, 기타소득은 `open` 항목으로 분류하여 본 리포트에 명시합니다.
2. **법정 서식 코드 상수 체계 (`ADM-F7` 타겟)**:
   - `src/lib/hr/withholding/constants.ts`에 국세청 원천징수이행상황신고서 (별지 제1호 서식, 2024.03.15 개정판 기준) 주석을 명시.
   - 코드 매핑:
     - `A01`: 근로소득 간이세액 (일반 정규직 근로자 급여)
     - `A02`: 근로소득 중도퇴사 (당월 퇴사 정산자)
     - `A04`: 근로소득 일용근로 (`PART_TIME_EMPLOYMENT`)
     - `A20`: 퇴직소득 (`Companies/{cc}/Severance` 연동)
     - `A25`: 사업소득 매월징수 (`FREELANCER_3_3` 연동)
     - `A40`: 기타소득 매월징수 (미래 확장용)
3. **불변 확정 스냅샷 (Immutable Confirmed Snapshot)**:
   - 확정 시 `Companies/{cc}/WithholdingReports/{yearMonth}`에 원천세 서식 집계 결과, 급여 건수, 총 지급액, 총 세액, 확정자(`confirmed_by`), 확정일시(`confirmed_at`)를 영구 저장.
   - 확정 실행 시 미확정 상태(`status !== 'CONFIRMED'`)인 급여가 하나라도 존재하면 400 에러와 함께 확정을 거부하도록 무결성 보장.
   - `WORMLogger`를 호출하여 원천세 스냅샷 확정 감사 이벤트를 변경 불가능하게 기록.
4. **급여 변동 추적 및 불일치 감지 (`diff.ts`)**:
   - 스냅샷이 확정된 이후, 원천 데이터인 급여 대장에 수정·추가·삭제가 발생하면 즉시 `has_diff: true` 및 차이 세부 내역(`diffs`)을 계산하여 반환.
   - 사용자에게 확정된 신고서와 현재 원천 급여 간의 왜곡을 인지할 수 있도록 지원.
5. **법정 서식 엑셀 및 CSV 내보내기**:
   - `exceljs`를 활용하여 원천징수이행상황신고서 공식 양식 스타일(헤더, 테두리, 숫자 포맷, 합계 행)이 적용된 엑셀 파일 생성.
   - Excel 호환 한글 UTF-8 BOM(`\uFEFF`)이 포함된 CSV 다운로드 지원.

## 4. 미수행 항목 및 발견 사항 (Open Items)
- **기타소득 독립 컬렉션 (Open)**: 상기 조사 결과와 같이 별도의 기타소득 관리 기능 및 컬렉션이 구비되지 않은 상태입니다. 차후 기타소득 지급명세서 모듈 개발 시 `A40` 서식 코드와 즉시 연동 가능하도록 어댑터 인터페이스가 준비되어 있습니다.
