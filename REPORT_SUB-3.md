# REPORT: SUB-3 — 외주관리 화면

## 1. 개요 및 구현 내역
- **생산 > 외주 대시보드 (`SubcontractDashboard.tsx`)**:
  - 상태 탭 (`SubcontractTabs.tsx`): `[전체]`, `[발주(DRAFT)]`, `[출고됨(ISSUED)]`, `[일부 입고(PARTIAL_RECEIVED)]`, `[입고 완료(RECEIVED)]`, `[정산 완료(SETTLED)]` 탭 필터링 및 새로고침 지원.
  - 상단 액션: `[외주처 잔량 현황]`, `[+ 외주 발주]`.
- **외주 발주 목록 (`SubcontractOrderList.tsx`)**:
  번호(`SC-0001`), 외주처, 공정, 가공품, 발주 수량, 입고 수량, 가공 단가, 상태 뱃지 테이블. 행 클릭 시 상세 모달 오픈.
- **발주 상세 (`SubcontractOrderDetailModal.tsx`)**:
  - 발주 개요 및 사급 자재 진행 현황 표 (`자재 | 1개당 | 출고 | 소요 | 손실 | 외주처 잔량`).
  - 액션 버튼 탭: `[사급 출고]`, `[가공품 입고]`, `[외주 정산]`.
- **발주 등록 모달 (`SubcontractOrderCreateModal.tsx`, `SubcontractMaterialFormRows.tsx`)**:
  외주처, 공정명, 가공품명, 발주수량, 단가, 납기일, 사급 자재 행 동적 추가/제거 및 BOM 기준 자재 입력 폼. `<ModalPortal>` 적용.
- **사급 출고 모달 (`SubcontractIssueModal.tsx`)**:
  발주 잔여 소요량 대비 출고 수량 입력 및 출고 확정. `<ModalPortal>` 적용.
- **가공품 입고 모달 (`SubcontractReceiveModal.tsx`)**:
  양품 수량, 불량 수량, 자재별 추가 손실량 입력 및 QMS 입고검사 연동 옵션 체크박스. 초과 입고 방지 유효성 검사. `<ModalPortal>` 적용.
- **외주 정산 모달 (`SubcontractSettleModal.tsx`)**:
  `입고 수량 × 가공 단가 = 정산 확정 금액(원)` 계산 표시 및 정산 확정. `<ModalPortal>` 적용.
- **외주처 현황 모달 (`SubcontractBalanceModal.tsx`)**:
  외주처 가상 창고의 자재별 현재고 및 미정산 가공비 집계 현황 카드 표시. `<ModalPortal>` 적용.
- **라우트 페이지 (`src/app/[lang]/production/subcontract/page.tsx`)**:
  다국어 라우트에서 `SubcontractDashboard` 렌더링.

---

## 2. 규격 준수 검증
- **파일 줄 수**: 모든 파일이 <= 179줄로 199줄 제한 엄격 준수.
- **화폐 단위**: `₩` 기호 0건 (`원`으로 일 통일).
- **KST 가드**: `.tsx` 파일 내 `.toLocaleString()` 호출 0건 (`Intl.NumberFormat('ko-KR')` 포맷터 사용).
- **모달 포탈**: 생성된 모든 모달 5종 `<ModalPortal>` 100% 래핑.
- **JSX 하드코딩 한글**: 0건 (`t('...')` 함수 완전 적용).
- **ESLint**: `--max-warnings 0` 통과 (0 errors, 0 warnings).

---

## 3. 수정 및 생성 파일 목록 (`owns` 대조)
- `src/components/production/subcontract/subcontractUtils.ts` (27줄)
- `src/components/production/subcontract/SubcontractTabs.tsx` (37줄)
- `src/components/production/subcontract/SubcontractOrderList.tsx` (70줄)
- `src/components/production/subcontract/SubcontractMaterialFormRows.tsx` (70줄)
- `src/components/production/subcontract/SubcontractOrderCreateModal.tsx` (162줄)
- `src/components/production/subcontract/SubcontractOrderDetailModal.tsx` (152줄)
- `src/components/production/subcontract/SubcontractIssueModal.tsx` (107줄)
- `src/components/production/subcontract/SubcontractReceiveModal.tsx` (147줄)
- `src/components/production/subcontract/SubcontractSettleModal.tsx` (105줄)
- `src/components/production/subcontract/SubcontractBalanceModal.tsx` (106줄)
- `src/components/production/subcontract/SubcontractDashboard.tsx` (142줄)
- `src/components/production/subcontract/subcontractUi.test.ts` (23줄)
- `src/app/[lang]/production/subcontract/page.tsx` (5줄)

---

## 4. 오케스트레이터 병합 가이드 (Menu & Translation Keys)

### A. `src/data/erpModules/operations.ts` 메뉴 등록 스니펫
`group.production.execution` ("공정 & 생산 지시")의 `subItems` 배열에 다음 항목을 추가하세요:
```ts
{
  key: "subcontract",
  href: "/production/subcontract",
  label: t('sub.production.subcontract') || '외주관리'
}
```

### B. `src/data/erpModules/categories.ts` 메뉴 등록 스니펫
`cat-production` 카테고리 하위의 `production-plan` 또는 `production-execution` 배열에 추가:
```ts
['production', 'subcontract']
```

### C. 신규 `t('...')` 한국어 번역 키 목록 (`src/locales/ko.json`)
```json
{
  "1개당": "1개당",
  "1개당 소요량": "1개당 소요량",
  "SKU": "SKU",
  "가공 단가": "가공 단가",
  "가공품": "가공품",
  "가공품 도착 및 입고": "가공품 도착 및 입고",
  "가공품 입고": "가공품 입고",
  "가공품 입고 처리 중 오류가 발생했습니다.": "가공품 입고 처리 중 오류가 발생했습니다.",
  "가공품명": "가공품명",
  "가공품명을 입력하세요": "가공품명을 입력하세요",
  "공정": "공정",
  "공정명": "공정명",
  "공정명을 입력하세요": "공정명을 입력하세요",
  "기출고": "기출고",
  "납기일": "납기일",
  "닫기": "닫기",
  "등록된 외주 발주 내역이 없습니다.": "등록된 외주 발주 내역이 없습니다.",
  "미정산 가공비": "미정산 가공비",
  "발주": "발주",
  "발주 / 입고량": "발주 / 입고량",
  "발주 등록": "발주 등록",
  "발주 수량": "발주 수량",
  "발주 잔여 수량을 초과하여 입고할 수 없습니다.": "발주 잔여 수량을 초과하여 입고할 수 없습니다.",
  "번호": "번호",
  "불량 수량": "불량 수량",
  "사급 자재 목록": "사급 자재 목록",
  "사급 자재 출고": "사급 자재 출고",
  "사급 자재 출고 중 오류가 발생했습니다.": "사급 자재 출고 중 오류가 발생했습니다.",
  "사급 자재 출고, 가공품 입고 및 외주비 정산 통합 관리": "사급 자재 출고, 가공품 입고 및 외주비 정산 통합 관리",
  "사급 자재 현황": "사급 자재 현황",
  "사급 출고": "사급 출고",
  "상태": "상태",
  "새로고침": "새로고침",
  "소요": "소요",
  "손실": "손실",
  "신규 외주 발주 등록": "신규 외주 발주 등록",
  "양품 또는 불량 수량을 1개 이상 입력해주세요.": "양품 또는 불량 수량을 1개 이상 입력해주세요.",
  "양품 수량": "양품 수량",
  "외주 가공비 정산": "외주 가공비 정산",
  "외주 발주": "외주 발주",
  "외주 발주 목록을 불러오는 중...": "외주 발주 목록을 불러오는 중...",
  "외주 발주 생성 중 오류가 발생했습니다.": "외주 발주 생성 중 오류가 발생했습니다.",
  "외주 발주번호": "외주 발주번호",
  "외주 정산": "외주 정산",
  "외주 정산 처리 중 오류가 발생했습니다. (마감 월 확인 필요)": "외주 정산 처리 중 오류가 발생했습니다. (마감 월 확인 필요)",
  "외주관리": "외주관리",
  "외주처": "외주처",
  "외주처 보관 자재 총량": "외주처 보관 자재 총량",
  "외주처 잔량": "외주처 잔량",
  "외주처 잔량 현황": "외주처 잔량 현황",
  "외주처 창고 자재 잔여 목록": "외주처 창고 자재 잔여 목록",
  "외주처 현황 및 잔여 재고": "외주처 현황 및 잔여 재고",
  "외주처명": "외주처명",
  "외주처명을 입력하세요": "외주처명을 입력하세요",
  "외주처에 보관 중인 잔여 자재가 없습니다.": "외주처에 보관 중인 잔여 자재가 없습니다.",
  "일부 입고": "일부 입고",
  "입고 검사 생성(QMS 연동)": "입고 검사 생성(QMS 연동)",
  "입고 수량": "입고 수량",
  "입고 완료": "입고 완료",
  "입고 처리 중...": "입고 처리 중...",
  "입고 확정": "입고 확정",
  "자재": "자재",
  "자재 추가": "자재 추가",
  "자재명": "자재명",
  "자재별 추가 손실량(선택)": "자재별 추가 손실량(선택)",
  "잔여 발주량": "잔여 발주량",
  "저장 중...": "저장 중...",
  "전체": "전체",
  "정산 누계": "정산 누계",
  "정산 대상 내역": "정산 대상 내역",
  "정산 완료": "정산 완료",
  "정산 중...": "정산 중...",
  "정산 확정": "정산 확정",
  "정산 확정 금액": "정산 확정 금액",
  "정산 확정 시 매입채무(외상매입금) 및 회계 전표가 자동 생성됩니다.": "정산 확정 시 매입채무(외상매입금) 및 회계 전표가 자동 생성됩니다.",
  "총 소요": "총 소요",
  "출고": "출고",
  "출고 수량": "출고 수량",
  "출고 처리 중...": "출고 처리 중...",
  "출고 확정": "출고 확정",
  "출고됨": "출고됨",
  "출고할 수량을 1개 이상 입력해주세요.": "출고할 수량을 1개 이상 입력해주세요.",
  "취소": "취소",
  "현재고": "현재고",
  "현황을 불러오는 중...": "현황을 불러오는 중..."
}
```
