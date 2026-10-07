# QC1 CAPA(8D) 화면 및 서버 결함 정정 완료 보고서

## 1. PLAN 1~6 항목 대비 표

| 항목 | 계획 요구사항 | 구현 내용 | 결과 |
|---|---|---|---|
| 1. capas PATCH 필드 격리 | eightDUpdates 7개 키만 허용, stage/company_code 등 임의 키 무시, 배열/문자열 형식 검증(위반 시 400 INVALID_8D_FIELD) | `ALLOWED_8D_KEYS` 필터링 및 형식 검증 로직 추가. 허용 키 외 무시, 형식 오류 시 400 반환 | PASS |
| 2. escalate-capa 기본값 제거 | d1_team 미전달 시 `[]`, d3_containment 미전달 시 `''` (지어낸 가짜 기본값 제거) | destructured body 기본값 제거 및 빈 배열/빈 문자열 폴백 적용 | PASS |
| 3. qmsCapa.logic.ts 순수 로직 | STAGE_ORDER, nextStagesFor, canEdit8D, diff8D(배열 줄바꿈 변환, 공백 줄 제거, 무변경 시 {}) | 순수 함수로 구현 및 `capaToForm`, 단계 레이블 헬퍼 분리 | PASS |
| 4. QmsNcrsTab 승격 연동 | 미승격 NCR에 "CAPA 승격" 버튼(처리 중 비활성) → POST escalate-capa(title 전달) → 성공 토스트 + 새로고침 콜백. 승격된 NCR은 CAPA 번호 배지 | 상태별 조건부 렌더링, `onRefresh` 콜백 호출 및 처리 중 disabled 처리 | PASS |
| 5. QmsCapasTab & QmsTabNav | QmsTab에 'capas' 추가, CAPA 목록 조회, 행 선택 시 8D 편집 패널, diff 기반 저장(비면 미호출), nextStagesFor 단계 버튼, VERIFYING 효과성 확인 토스트, 리터럴 t() switch | `QmsCapasTab.tsx`(192줄) 및 `QmsTabNav.tsx` 탭 버튼 구현 완료 | PASS |
| 6. QmsDashboardView 반영 | capas 탭 렌더 1줄, NCR 탭 새로고침 콜백 전달, 파일 줄 수 증가 방지(445줄 이하 유지) | `QmsCapasTab` 렌더 및 `fetchQmsData` 콜백 전달, 인라인 압축으로 439줄 축소 | PASS |

## 2. QmsDashboardView 줄 수 전후

- 변경 전: 446줄
- 변경 후: 439줄 (7줄 감소, 기준선 445줄 이하 완벽 준수)

## 3. 테스트 이름 및 통과 내역

### `src/app/api/qms/capas/route.qc1.test.ts`
- `PATCH /api/qms/capas - 8D 필드 격리 및 유효성 검증 > eightDUpdates에 stage, company_code를 섞어 보내도 문서 update에 포함되지 않는다` (PASS)
- `PATCH /api/qms/capas - 8D 필드 격리 및 유효성 검증 > 허용된 8D 키는 정상적으로 update에 반영된다` (PASS)
- `PATCH /api/qms/capas - 8D 필드 격리 및 유효성 검증 > d2_problem이 숫자인 경우 400 반환 및 update 0회` (PASS)
- `PATCH /api/qms/capas - 8D 필드 격리 및 유효성 검증 > d1_team이 배열이 아닌 문자열인 경우 400 반환` (PASS)
- `POST /api/qms/ncrs/[id]/escalate-capa - 지어낸 기본값 제거 > body에 d1_team, d3_containment가 없으면 저장 값이 []와 빈 문자열이다` (PASS)

### `src/components/qms/tabs/qmsCapa.logic.test.ts`
- `qmsCapa.logic > nextStagesFor > 각 단계별 전이 가능 목록을 반환한다` (PASS)
- `qmsCapa.logic > nextStagesFor > STAGE_ORDER의 모든 단계를 처리한다` (PASS)
- `qmsCapa.logic > canEdit8D > CLOSED와 CANCELLED 단계에서는 편집이 불가능하다` (PASS)
- `qmsCapa.logic > canEdit8D > 그 외 진행 단계에서는 편집이 가능하다` (PASS)
- `qmsCapa.logic > diff8D > 변경사항이 없으면 빈 객체를 반환한다` (PASS)
- `qmsCapa.logic > diff8D > 문자열 필드 변경 시 해당 필드만 반환한다` (PASS)
- `qmsCapa.logic > diff8D > 배열 필드의 줄바꿈 문자열을 배열로 변환하여 diff를 생성한다` (PASS)
- `qmsCapa.logic > diff8D > 배열 변환 시 공백 줄 및 전후 공백을 제거한다` (PASS)
- `qmsCapa.logic > diff8D > 배열에 공백 줄만 추가된 경우 변경 없음으로 판정한다` (PASS)

### 기존 테스트 무수정 통과
- `src/app/api/qms/capas/route.test.ts` (PASS)
- `src/app/api/qms/ncrs/qms-escalate-capa.test.ts` (PASS)
- 전체 QMS 테스트 스위트: Test Files 28 passed (28), Tests 177 passed (177)

## 4. verify 실행 결과 끝 10줄 (exit code 0)

```
[i18n-checker] Dynamic t(identifier) calls ratchet baseline (maxDynamicI18nCalls): 97
✅ [i18n-checker] 0 dot-notation translation keys missing.
✅ [i18n-checker] Other missing keys count (53) within ratchet limit (129).
✅ [i18n-checker] Dynamic t(identifier) calls count (97) within ratchet limit (97).
✅ [i18n-checker] Hardcoded Korean JSX count (661) within ratchet limit (697).
⚠️ [i18n-checker] WARN: Detected 5 candidate files defining constant objects with Korean values:
  - src/components/common/BusinessCheckInput.tsx
  - src/components/common/MesWeatherWidget.tsx
  - src/components/common/OcrDocumentScannerModal.tsx
  - src/components/finance/CreditRiskAlarmBanner.tsx
  - src/components/PolicyModal.tsx
✅ [i18n-checker] All i18n checks passed cleanly!
[Line Guard] 200줄 초과 파일 개수: 27 (기준선: 28)
[Line Guard] PASS: 기준선을 27로 낮출 수 있습니다. (현재: 27 / 기존 기준선: 28)
```
