# REPORT PGR66-STAFF

## 1. 바뀐 파일과 줄 수 (총 17개 파일)

| 구분 | 파일 경로 | 전체 줄 수 | 비고 |
|---|---|---|---|
| DB 마이그레이션 | `db/migrations/0058_employee_rank_work_type.sql` | 4줄 | `app.employee`에 `rank`, `work_type` 열 추가 및 CHECK 제약 |
| 리소스 정의 | `src/server/resources/domains/hr_approval_hr1.ts` | 150줄 | `employeesResource.listColumns`에 `rank`, `work_type` 추가 |
| 서버 로직 | `src/server/hr/employeeProfile.ts` | 63줄 | `employeeProfileSchema`, `updateEmployeeProfile` 구현 |
| API 라우트 | `src/app/api/v2/hr/employees/[id]/profile/route.ts` | 29줄 | `PATCH /api/v2/hr/employees/[id]/profile` (MFA 강제, defineRoute) |
| 클라이언트 훅 | `src/hooks/useStaffManagement.ts` | 198줄 | `v2Fetch` 전환, 회사 ID 헤더 전달, 200줄 미만 준수 |
| 클라이언트 액션 | `src/hooks/staff-management/staffActions.ts` | 143줄 | 직급/근무형태 변경 시 `v2Fetch` PATCH 호출 및 레거시 `/api/hr/staff` 제거 |
| 단위 테스트 | `src/hooks/staff-management/staffActions.v2.test.ts` | 87줄 | A1~A4 검증 (Node 환경 Vitest) |
| PG 통합 테스트 | `tests/pg/pgr66_employee_profile.test.ts` | 191줄 | P1~P8 검증 (200줄 미만 준수) |
| OEE UI 컴포넌트 | `src/app/[lang]/production/equipment/components/OeeRecordPanel.tsx` | 42줄 | 쉬운 문구 적용 ('설비 종합 효율', '준비 중' 등) |
| OEE 대시보드 위젯 | `src/components/dashboard/custom/CustomDashboardMetricsExtra.tsx` | 161줄 | 문구 개편 + `oeeSummary.oeePercent >= 85` 조건부 렌더링 |
| 위젯 옵션 설정 | `src/components/dashboard/custom/customWidgetOptions.ts` | 91줄 | 직관적인 쉬운 문구 반영 |
| 매뉴얼 데이터 | `src/components/common/manual/manualDrawerData.ts` | 184줄 | OEE 관련 매뉴얼 문구 표준화 |
| 다국어 사전 (ko) | `src/locales/ko.json` | 11258줄 | 신규 13개 번역 키 추가 |
| 다국어 사전 (en) | `src/locales/en.json` | 10707줄 | 신규 13개 영문 번역 추가 |
| 다국어 사전 (ja) | `src/locales/ja.json` | 10666줄 | 신규 13개 일문 번역 추가 |
| 다국어 사전 (zh) | `src/locales/zh.json` | 10664줄 | 신규 13개 중문 번역 추가 |
| 완료 보고서 | `REPORT_PGR66-STAFF.md` | 본 파일 | 작업 완료 결과 보고서 |

## 2. §0 구현 전 실패 항목

구현 전 `tests/pg/pgr66_employee_profile.test.ts` 실행 결과 (7 failed | 1 passed):
- **P1: aal2, { rank: "과장", work_type: "프리랜서" } -> 200, DB updated**: 실패 (`expected 501 to be 200`)
- **P2: GET /api/v2/r/employees returns rank and work_type**: 실패 (`expected undefined to be '과장'`)
- **P3: { work_type: "알바" } only -> 200, rank is kept as "과장"**: 실패 (`expected 501 to be 200`)
- **P4: invalid rank/work_type/extra or empty -> 400 VALIDATION_ERROR**: 실패 (`expected 501 to be 400`)
- **P5: aal1 -> 403 MFA_REQUIRED**: 실패 (`expected 501 to be 403`)
- **P6: noPerm -> 403**: 실패 (`expected 501 to be 403`)
- **P7: companyB employee id with companyA header -> 404 EMPLOYEE_NOT_FOUND**: 실패 (`expected 501 to be 404`)

*(P8: 관리자 Client `UPDATE app.employee SET rank = '회장'`은 컬럼 부재로 query reject되어 pass)*

## 3. verify 단계별 결과

| 단계 | 실행 명령어 | 파일별 통과 수 / 결과 | 판정 |
|---|---|---|---|
| 1. TypeScript 컴파일 | `npx tsc --noEmit -p .` | 0 errors | **PASS** (exit 0) |
| 2. PG 통합 테스트 | `npx vitest run -c vitest.pg.config.mts tests/pg/pgr66_employee_profile.test.ts tests/pg/aal2_sensitive.test.ts` | 2 파일 14 테스트 통과 (8 passed + 6 passed) | **PASS** (exit 0) |
| 3. 단위 테스트 | `npx vitest run src/hooks/staff-management src/components/common/manual src/app/api/all-modules-enterprise.test.ts` | 3 파일 12 테스트 통과 (4 passed + 1 passed + 7 passed) | **PASS** (exit 0) |
| 4. UI 테스트 | `npx vitest run -c vitest.ui.config.mts src/components/staff/__tests__/staffManagement.ui.test.tsx src/components/dashboard/__tests__/customDashboard.ui.test.tsx` | 2 파일 7 테스트 통과 (6 passed + 1 passed) | **PASS** (exit 0) |
| 5. i18n 검증 | `npm run check-i18n` | 0 corrupted, 0 missing, Dynamic/Hardcoded 기준치 이내 | **PASS** (exit 0) |
| 6. 줄 수 검증 (래칫) | `node scripts/harness/line-guard.mjs` | 200줄 초과 파일 개수: 0 (기준선: 0) | **PASS** (exit 0) |
| 7. 모달 포털 검증 | `node scripts/harness/modal-portal-guard.mjs` | 1432 files scanned, 0 unportaled modal elements | **PASS** (exit 0) |
| 8. 뷰 인라인 검증 | `node scripts/harness/view-inline-guard.mjs` | 0 violations found | **PASS** (exit 0) |
| 9. 라우트 파라미터 검증 | `node scripts/harness/route-params-guard.mjs` | 58 violations across 288 dynamic routes (within baseline 58) | **PASS** (exit 0) |
| 10. ESLint | `npm run lint` | errors=0 warnings=206 (max=220) | **PASS** (exit 0) |

## 4. 남은 막음 표

| 파일 | 줄 | 기다리는 기능 / 사유 |
|---|---|---|
| 없음 | - | 모든 요구사항 완전 구현 및 검증 통과 |

## 5. 결론 및 커밋 준비

- `app.employee` 테이블에 `rank` 및 `work_type` 열 추가 및 CHECK 제약 마이그레이션(`0058_employee_rank_work_type.sql`) 완료
- `employeesResource.listColumns`에 열 노출 및 `/api/v2/hr/employees/[id]/profile` 전용 PATCH 라우트 신설 완료
- `useStaffManagement` 및 `staffActions`에서 v2 호출로 전환 및 Firebase 레거시 폴백 제거 완료
- OEE 관련 문구를 직관적이고 쉬운 우리말로 표준화하고 4개 언어(ko, en, ja, zh) 번역 동기화 완료
- `CustomDashboardMetricsExtra`의 고효율 가동 배지 조건(`oeePercent >= 85`) 적용 완료
- verify 10개 검증 전체 통과 (0 errors, exit 0)
