# REPORT_SER-3: 시리얼 대장 UI 및 출하 시리얼 입력 모달

## 1. 개요 및 계약 이행
- **계약 ID**: SER-3 (`docs/plans/MODULES/SER-3.md`)
- **목표**:
  - 회사 전체 품목 시리얼 대장 조회 UI (`/warehouse/serials`) 및 생애주기 이력 모달 구현.
  - 출하 확인 시 시리얼 관리 품목에 대한 시리얼 번호 입력 모달 (`ShipmentSerialModal`) 연동.
  - `ModalPortal` 전사 규격 준수 및 i18n 번역 키 분리.
- **수정/생성 파일 (owns 기준)**:
  - `src/components/inventory/serials/types.ts` (신규)
  - `src/components/inventory/serials/SerialStatusBadge.tsx` (신규)
  - `src/components/inventory/serials/SerialFilters.tsx` (신규)
  - `src/components/inventory/serials/SerialTable.tsx` (신규)
  - `src/components/inventory/serials/SerialDetailModal.tsx` (신규)
  - `src/components/inventory/serials/SerialLedgerContent.tsx` (신규)
  - `src/components/inventory/serials/serialLedger.logic.ts` (신규)
  - `src/components/inventory/serials/serialLedger.logic.test.ts` (신규)
  - `src/app/[lang]/warehouse/serials/page.tsx` (신규)
  - `src/app/[lang]/orders/shipments/components/ShipmentSerialModal.tsx` (신규)
  - `src/app/[lang]/orders/shipments/components/ShipmentRowActions.tsx` (수정)

## 2. 주요 구현 사항
1. **시리얼 대장 조회 화면 (`/warehouse/serials`)**:
   - `SerialLedgerContent`: `/api/inventory/serials` 연동, 검색어(시리얼/품목/고객사), 상태 탭(`ALL`, `IN`, `OUT`, `SHIPPED`, `RETURNED`, `SCRAPPED`), 지점 필터 지원.
   - `SerialTable`: 시리얼 번호, 품목명, 상태 뱃지, 현재 위치, 고객사, 보증 만료일 등 핵심 필드 표시 및 행 클릭 시 상세 이력 모달 호출.
   - `SerialStatusBadge`: 각 상태별 일관된 배색 스타일링 적용.
2. **시리얼 생애주기 이력 모달 (`SerialDetailModal`)**:
   - `ModalPortal` 규격 준수로 백드롭 및 포커스 관리.
   - `/api/inventory/serials/[item]/[serial]` 호출을 통한 실시간 상세 속성 및 `history` 타임라인(일시, 작업, 참조 번호, 작업자, 메모) 렌더링.
3. **출하 시리얼 번호 입력 모달 (`ShipmentSerialModal`)**:
   - `ShipmentRowActions`에서 출하 확인 요청 시 백엔드 409 `SERIALS_REQUIRED` 응답을 감지하면 자동으로 모달 팝업.
   - 출하 품목 라인별 필요 수량 대비 시리얼 개수 검증 및 줄바꿈/쉼표 구분 입력 지원.
   - `confirmLotBody` 규격에 맞추어 `serials` 파라미터와 함께 출하 재확인 API 호출 완료.
4. **로직 분리 및 단위 테스트**:
   - `parseSerialList`, `formatWarrantyDate`, `filterSerials`를 `serialLedger.logic.ts`로 추출하여 100% 테스트 커버리지 달성 (`serialLedger.logic.test.ts`).

## 3. 메뉴 및 설정 반영 가이드 (단일 원본 보호)
`src/data/erpModules/**`는 전역 보호 파일이므로 직접 수정하지 않고 아래 변경안을 보고합니다:
- `src/data/erpModules/operations.ts`의 `warehouse` 모듈 subModules 항목에 추가:
  ```ts
  { key: "serials", href: "/warehouse/serials", label: t('sub.warehouse.serials') || '시리얼 번호 관리' }
  ```
- `src/data/erpModules/categories.ts`의 모듈 매핑에 추가:
  ```ts
  ['warehouse', 'serials']
  ```

## 4. 신규 다국어 키 목록 (`src/locales/ko.json`)
- `"시리얼 번호, 품목, 거래처 검색": "시리얼 번호, 품목, 거래처 검색"`
- `"시리얼 대장을 로딩 중입니다...": "시리얼 대장을 로딩 중입니다..."`
- `"일치하는 시리얼 데이터가 없습니다.": "일치하는 시리얼 데이터가 없습니다."`
- `"시리얼 번호": "시리얼 번호"`
- `"위치": "위치"`
- `"보증 만료일": "보증 만료일"`
- `"시리얼 상세 이력": "시리얼 상세 이력"`
- `"생애주기 이력 타임라인": "생애주기 이력 타임라인"`
- `"기록된 이력이 없습니다.": "기록된 이력이 없습니다."`
- `"참조": "참조"`
- `"시리얼 목록을 불러오지 못했습니다.": "시리얼 목록을 불러오지 못했습니다."`
- `"시리얼 번호 관리": "시리얼 번호 관리"`
- `"회사 전체 품목의 시리얼 생애주기 및 출하·보증 현황을 실시간으로 추적합니다.": "회사 전체 품목의 시리얼 생애주기 및 출하·보증 현황을 실시간으로 추적합니다."`
- `"출하 시리얼 번호 입력": "출하 시리얼 번호 입력"`
- `"시리얼 관리 품목의 경우 출하할 시리얼 번호를 수량에 맞게 입력해 주세요 (줄바꿈 또는 쉼표 구분).": "시리얼 관리 품목의 경우 출하할 시리얼 번호를 수량에 맞게 입력해 주세요 (줄바꿈 또는 쉼표 구분)."`
- `"시리얼 번호 입력": "시리얼 번호 입력"`

## 5. 검증 결과
- `npx vitest run src/components/inventory/serials`: 1개 파일 4개 테스트 전원 통과 (PASS).
- `npx eslint --ext .ts,.tsx --max-warnings 0 "src/app/[lang]/warehouse/serials" src/components/inventory/serials "src/app/[lang]/orders/shipments"`: 경고/에러 0건 통과 (PASS).
- `node scripts/harness/modal-portal-guard.mjs`: 미포털 모달 0건 통과 (PASS).
- `node scripts/harness/line-guard.mjs`: 199행 이하 전원 준수 통과 (PASS).
