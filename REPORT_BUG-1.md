# REPORT_BUG-1: 작업자 보고로 모인 작은 버그 4건 & QMS 정정 구조 조사

## 1. 수정 파일과 OWNS 대조
- `src/components/dashboard/InventoryTab.tsx` (OWNS 포함, 수정 완료 - 164줄)
- `src/components/dashboard/custom/CustomWidgetConfigModal.tsx` (OWNS 포함, 수정 완료 - 145줄)
- `src/app/[lang]/mfa-recovery/useMfaRecovery.ts` (OWNS 포함, 수정 완료 - 178줄)
- `src/components/sales/frames/SalesCrmFrame.tsx` (OWNS 포함, 수정 완료 - 137줄)
- `src/components/sales/frames/useSalesCrm.ts` (OWNS 포함, 확인 결과 이미 `loading` 반환 및 t('...')/replace 패턴 완료되어 있어 추가 수정 불필요 - 141줄)
- `REPORT_BUG-1.md` (OWNS 포함, 본 보고서 작성)

모든 파일은 199줄 이하(최대 178줄)이며 UTF-8 no-BOM을 준수합니다.

## 2. 작업 상세
1. **`InventoryTab.tsx`**: `totalCount?: number`, `itemsPerPage?: number` props를 옵셔널로 선언하고, `resolvedTotalCount = totalCount !== undefined ? totalCount : allItems.length`, `resolvedItemsPerPage = itemsPerPage !== undefined ? itemsPerPage : 50` 기본값 fallback을 적용하여 하드코딩 제거 완료.
2. **`CustomWidgetConfigModal.tsx`**: `useEffect`를 추가하여 모달이 열릴 때(`isOpen`이 true) 또는 `currentVisibility`가 변경될 때 내부 `config` 상태를 `currentVisibility`로 최신 동기화하도록 개선 완료.
3. **`useMfaRecovery.ts`**: 빈 의존성 `useEffect` 내부에서 호출하는 비동기 함수 `completeSignIn`(및 호출되는 `generateSecret`)의 정의를 `useEffect` 위로 배치하여 TDZ 및 순서 불일치 방지 완료.
4. **`SalesCrmFrame.tsx` & `useSalesCrm.ts`**: `useSalesCrm`에서 `loading` 상태를 구조분해 할당받아, `loading` 시 로딩 스피너(`Loader2` animate-spin) 및 `t("데이터를 불러오는 중...")` 안내 문구를 표시하도록 구현 완료. `useSalesCrm.ts`의 STATUS.md 56행 이슈(템플릿 리터럴 및 하드코딩)는 이전 커밋(71563a9)에서 이미 `t("단계가 {stage}(으)로 상향되었습니다.").replace(...)` 형태로 정상 수정되어 있음을 확인.

## 3. QMS 정정(Corrections) 구조 조사 결론
- **조사 대상**: `src/app/api/qms/inspections/route.ts` (PATCH, GET), `src/components/qms/tabs/QmsInspectionsTab.tsx`, `src/app/api/qms/coa/route.ts` 등
- **현상**:
  - `PATCH /api/qms/inspections` 호출 시 `docRef.collection('corrections').doc()`에만 정정 이력(정정자, 사유, 원본 스냅샷, 정정 필드)을 write하고 부모 `qms_inspection_results` 문서 필드는 업데이트하지 않음.
  - 단일 조회 `GET /api/qms/inspections?inspectionId=...` 시에만 하위 `corrections`를 읽어 `has_corrections: boolean`, `corrections: [...]`를 반환함. 목록 조회(`GET /api/qms/inspections`)에서는 subcollection을 조회하지 않음.
  - 화면인 `QmsInspectionsTab.tsx`는 부모 문서 필드(`judgment`, `sample_size`, `defect_count`, `effective_judgment` 등)만 표시하며, `has_corrections`나 하위 정정값을 전혀 렌더링하지 않음.
- **결론**:
  - 규제 준수(ISO 9001, FDA 21 CFR Part 11, GMP Data Integrity) 관점에서 원본 검사 기록은 불변(WORM - Write Once Read Many)으로 보존되어야 하므로 하위 `corrections` 서브컬렉션으로 감사 추적(Audit Trail)을 누적하는 아키텍처 자체는 의도된 설계입니다 (`qms-holds.coa.test.ts`에서도 'WORM corrections' 명시).
  - 하지만 현재 구현에서는:
    1) 부모 문서의 최종 유효 필드(예: `effective_judgment`나 `last_corrected_at`)를 갱신하지 않아 메인 레코드만 보면 정정 여부를 알 수 없고,
    2) `QmsInspectionsTab` 화면에서도 정정 이력 표시 뱃지나 최종 정정값을 오버레이하여 보여주는 UI가 누락되어 있어, 사용자가 화면에서 정정 결과를 인지할 수 없는 상태입니다.
  - 차후 개선 시: 원본 불변 감사 로그(WORM)는 유지하되, 부모 문서에 `has_corrections`, `last_corrected_at` 및 허용된 필드의 유효 상태(`effective_*`)를 업데이트하고, `QmsInspectionsTab`에 정정 배지 및 보정값 툴팁/상세 모달을 연동하는 것이 바람직합니다. (계약에 따라 코드 수정은 하지 않음).

## 4. 검증 결과
- **타깃 단위 테스트**:
  `npx.cmd vitest run src/components/dashboard src/components/sales`
  - 결과: 10 test files passed, 72 tests passed (exit code 0).
- **ESLint**:
  `npx.cmd eslint --ext .ts,.tsx --max-warnings 0 src/components/dashboard/InventoryTab.tsx src/components/dashboard/custom/CustomWidgetConfigModal.tsx src/app/[lang]/mfa-recovery/useMfaRecovery.ts src/components/sales/frames/useSalesCrm.ts src/components/sales/frames/SalesCrmFrame.tsx`
  - 결과: 경고/에러 0건 통과 (exit code 0).
- **모달 포털 가드**:
  `node scripts/harness/modal-portal-guard.mjs`
  - 결과: PASS (1043 files scanned, 0 unportaled modal elements).
- **줄 수 검사**:
  - `InventoryTab.tsx`: 164줄 (<= 199)
  - `CustomWidgetConfigModal.tsx`: 145줄 (<= 199)
  - `useMfaRecovery.ts`: 178줄 (<= 199)
  - `useSalesCrm.ts`: 141줄 (<= 199)
  - `SalesCrmFrame.tsx`: 137줄 (<= 199)
- **BOM 검사**:
  - 수정/확인된 5개 파일 모두 UTF-8 no-BOM 확인.

## 5. 새 ko.json 키
- 신규 등록 필요한 `t('...')` 키: **0개** (기존 등록된 `"데이터를 불러오는 중..."` 재사용).

## 6. 못 한 항목 및 범위 밖 발견 사항
- **못 한 항목**: 없음 (모든 요청 사항 완료).
- **범위 밖 발견 사항**:
  - `scripts/check_i18n.js` 실행 시 타 작업자(UX-5)의 미커밋 파일들(`src/app/[lang]/**/loading.tsx`, `error.tsx` 등)로 인해 하드코딩 한글 JSX 카운트가 597개로 래칫 한도(581개)를 초과함. (본 작업에서 수정한 파일에는 하드코딩 JSX 0개).
  - `node scripts/harness/line-guard.mjs` 실행 시 타 작업자가 수정한 `src/services/scm/edi/outboundSend.ts`가 202줄로 200줄 초과 상태임. (본 작업 파일들은 모두 178줄 이하).
