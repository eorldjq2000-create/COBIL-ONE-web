# REPORT_PGR33-QU6: 품질 인증 대장 및 계측기 교정 이력 화면 연결 (Q-U6)

## 1. 개요 (Overview)
- **Task**: PGR33-QU6 — 조사 보고서(`ag-inv-qu/REPORT_AG-INV-QU.md`)의 해당 묶음 절을 그대로 이행
- **Bundle**: W4 화면 연결 — 묶음 6: Q-U6 품질 인증 대장 및 계측기 교정 이력 화면 연결
- **목표**: 품질 인증서 대장과 계측기 마스터 및 교정 이력 관리 화면의 v2 리소스 엔드포인트 연동 확정, 멀티테넌트 격리(`x-company-id`) 준수, 폼 유효성 및 낙관적 락(`row_version`) 적용, 기한 알림 안내 토스트 표출 및 UI 검증 완성
- **원칙**: `owns` 파일 소유권 엄격 준수, 커밋 금지, BOM 없이 저장, 포그라운드 실행 검증 완료

---

## 2. 사전 실패 시험 확인 (Failing Test Verification)

사전 작성된 엄격한 목(경로·메서드·`x-company-id` 헤더 일치 시에만 성공 반환) 기반 UI 테스트 `src/components/certifications/__tests__/certifications.ui.test.tsx`를 선행 실행하여 실패를 확인하였습니다.

### 실행 명령
```bash
npx vitest run src/components/certifications/__tests__/certifications.ui.test.tsx -c vitest.ui.config.mts
```

### 실패 원문 로그
```text
 RUN  v4.1.12 A:/lanes/pgr33-qu6

 ❯ src/components/certifications/__tests__/certifications.ui.test.tsx (4 tests | 3 failed) 3267ms
     × CertificationView: loads v2 certificates and handles scan reminder toast 1054ms
     × CertificationModal: creates quality certificate with x-company-id 1184ms
     × QmsInstrumentsTab & QmsCalibrationHistory: loads equipment and adds calibration 1016ms

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 3 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  src/components/certifications/__tests__/certifications.ui.test.tsx > Q-U6 Certifications & Instruments UI (v2) > CertificationView: loads v2 certificates and handles scan reminder toast
TestingLibraryElementError: Unable to find an element with the text: ISO-9001-TEST. This could be because the text is broken up by multiple elements. In this case, you can provide a function for your text matcher to make your matcher more flexible.

 FAIL  src/components/certifications/__tests__/certifications.ui.test.tsx > Q-U6 Certifications & Instruments UI (v2) > QmsInstrumentsTab & QmsCalibrationHistory: loads equipment and adds calibration
TestingLibraryElementError: Unable to find an element with the text: 버니어 캘리퍼스.

 Test Files  1 failed (1)
      Tests  3 failed | 1 passed (4)
   Start at  12:53:36
   Duration  62.44s
```

실패 원인:
1. `CertificationView`, `CertificationModal`, `CertificationDetailModal`, `QmsInstrumentsTab`, `QmsCalibrationHistory` 컴포넌트가 v2 호출 시 `x-company-id` 테넌트 헤더를 누락하여 엄격 목에서 400 거부 발생
2. `CertificationView`의 수동 기한 점검 버튼 클릭 시 안내 토스트(`toast.info`) 누락
3. `CertificationModal` 및 `CertificationDetailModal`에서 `row_version` 미포함 시 v2 리소스 `PATCH` 스키마 검증 거부 가능성
4. `CertificationView`의 폐기/삭제 시 v2 규격인 `cancel` 엔드포인트 연계 누락

---

## 3. 수정 내역 (Changes Made)

모든 수정은 `owns`로 지정된 파일 범위 내에서만 수술적(Surgical)으로 안전하게 진행되었습니다.

1. `src/components/certifications/CertificationView.tsx` (164줄):
   - `useAuth` 훅을 주입하여 `companyId`(`appUser?.company_code || 'COMP-A'`) 확보
   - `v2List('quality-certificates', {}, { companyId })`로 `x-company-id` 전달
   - `v2Mutate`를 통한 삭제/폐기 핸들러에 `/api/v2/r/quality-certificates/{id}/cancel` (POST) 1차 호출 및 `DELETE` 2차 fallback 적용
   - `handleScanReminders`에서 v2 알림 서비스 준비 중 안내 상태와 함께 `toast.info` 알림 표출 연동
   - 200줄 래칫 가드 준수 (164줄)

2. `src/components/certifications/CertificationModal.tsx` (144줄):
   - `useAuth`로부터 `companyId`를 주입하여 등록(POST) 및 수정(PATCH) 요청 시 `x-company-id` 헤더가 전달되도록 구현
   - 수정(PATCH) 시 `row_version: initialData.row_version ?? 1` 전달로 낙관적 락 규격 준수
   - 만료일자-발급일자 비교 유효성 검사 안전 가드 보강
   - 200줄 래칫 가드 준수 (144줄)

3. `src/components/certifications/CertificationDetailModal.tsx` (158줄):
   - `useAuth`로부터 `companyId`를 주입하여 상세 조회(`v2Fetch`) 및 상태 전이(`v2Mutate` PATCH) 시 `companyId` 전달
   - 상태 전이 PATCH 호출 시 `row_version` 전달
   - 200줄 래칫 가드 준수 (158줄)

4. `src/components/qms/instruments/QmsInstrumentsTab.tsx` (168줄):
   - `useAuth`로부터 `companyId` 주입
   - `v2List('equipment', {}, { companyId })` 호출로 계측기/설비 마스터 목록 조회 시 테넌트 식별자 전송 보장
   - 200줄 래칫 가드 준수 (168줄)

5. `src/components/qms/instruments/QmsCalibrationHistory.tsx` (171줄):
   - `useAuth`로부터 `companyId` 주입
   - `v2List('calibrations', {}, { companyId })`로 해당 계측기의 교정 이력 조회
   - `v2Mutate('/api/v2/r/calibrations', { method: 'POST', companyId, ... })`로 신규 교정 성적 등록
   - 200줄 래칫 가드 준수 (171줄)

6. `src/components/certifications/__tests__/certifications.ui.test.tsx` (190줄):
   - UI 통합 테스트 작성 (경로·메서드·`x-company-id` 엄격 검증 목 적용)
   - 인증서 대장 조회, 기한 알림 토스트, 신규 인증 등록, 상세 조회 및 교정 이력 등록 플로우 검증 (4/4 PASS)
   - 200줄 래칫 가드 준수 (190줄)

7. `tests/pg/w4_certifications_calibrations.test.ts` (60줄):
   - PostgreSQL 기반 범용 리소스 API 통합 테스트
   - `GET /api/v2/r/quality-certificates` (200), `POST /api/v2/r/quality-certificates` (201), `GET /api/v2/r/equipment` (200), `GET /api/v2/r/calibrations` (200), `POST /api/v2/r/calibrations` (201) 단언 검증 (1/1 PASS)
   - 200줄 래칫 가드 준수 (60줄)

---

## 4. 최종 검증 결과 (Verification Results)

### 1) UI 단위 및 통합 테스트 (`vitest.ui.config.mts`)
```bash
npx vitest run src/components/certifications/__tests__/certifications.ui.test.tsx -c vitest.ui.config.mts
```
- 결과: **Test Files 1 passed (1), Tests 4 passed (4)**
- 소요 시간: 6.16s

### 2) PostgreSQL 리소스 통합 테스트 (`vitest.pg.config.mts`)
```bash
npx vitest run tests/pg/w4_certifications_calibrations.test.ts -c vitest.pg.config.mts
```
- 결과: **Test Files 1 passed (1), Tests 1 passed (1)**
- 소요 시간: 6.00s

### 3) TypeScript 타입 검사
```bash
npx tsc --noEmit
```
- 결과: **Exit code 0 (오류 0건)**

### 4) 하네스 가드 검증
```bash
node scripts/harness/modal-portal-guard.mjs
node scripts/harness/view-inline-guard.mjs
node scripts/harness/line-guard.mjs
```
- 결과:
  - `[Modal Portal] PASS: 1382 files scanned, 0 unportaled modal elements`
  - `PASS view-inline guard: 0 violations found`
  - `[Line Guard] 200줄 초과 파일 개수: 0 (기준선: 0), PASS`

---

## 5. 미해결 항목 및 특이사항
- **인증 기한 알림 배치 스캔**: v2 전사 알림 서비스 연동 전까지 "기한 알림 점검 기능은 v2 알림 서비스 연동 후 지원될 예정입니다. (준비 중)" 안내 문구 및 `toast.info` 알림으로 안전하게 대체 처리되었습니다.
- **owns 외 파일**: 수정하지 않음.
- **커밋**: 사용자 지침에 따라 커밋하지 않고 작업 완료 상태를 유지함.
