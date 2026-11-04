# REPORT_IMP-2: 수입관리·통관 화면

## 1. 수정 파일 목록 (owns 대조)
모든 컴포넌트와 페이지 파일은 `owns` 계약 범위 내에 존재하며, 전 파일이 `<= 199` 줄 규격, NO UTF-8 BOM, NO `₩` 심볼(대신 `원` 표기), NO `.toLocaleString()`(대신 `Intl.NumberFormat` 사용)을 엄격히 준수합니다.

### components (`src/components/trade/imports/**`)
- `src/components/trade/imports/types.ts`: 통화 포맷터(`formatKrw`, `formatForeign`, `formatNumber`), 탭 키 타입 및 재내보내기 (35줄)
- `src/components/trade/imports/ImportStatusBadge.tsx`: 수입 단계별(발주/선적/도착/통관/입고/정산) 상태 뱃지 컴포넌트 (52줄)
- `src/components/trade/imports/useImportShipments.ts`: 목록 조회, 상태 필터링, 검색, 상태 갱신 React 훅 (76줄)
- `src/components/trade/imports/ImportShipmentList.tsx`: 수입 목록 테이블, 상태별 탭, 검색바, 신규 등록 버튼 (150줄)
- `src/components/trade/imports/ImportCreateModal.tsx`: `<ModalPortal>` 기반 신규 수입 건(공급사, 발주번호, 통화, 환율, 기본품목) 등록 모달 (146줄)
- `src/components/trade/imports/ImportDetailHeader.tsx`: 뒤로가기 네비게이션, 관리번호, 공급사명, 상태 뱃지, 발주환율 요약 헤더 (57줄)
- `src/components/trade/imports/ImportShipmentLinesTable.tsx`: 발주 및 수입 품목 내역 테이블 (50줄)
- `src/components/trade/imports/ImportShipmentTab.tsx`: 선적 서류, B/L 번호, 선사, 출항/도착예정일/도착일 입력 및 선적·도착 완료 전이 액션 (160줄)
- `src/components/trade/imports/ImportCustomsTab.tsx`: 수입신고번호, 통관일, 관세·부가세·수수료 입력 및 관세청 UNI-PASS API 실시간 화물정보 연동 (157줄)
- `src/components/trade/imports/ImportLandedPreviewTable.tsx`: 물품가, 관세 배분, 부대비용 배분, 입고 단가 실시간 계산 미리보기 테이블 (67줄)
- `src/components/trade/imports/ImportCostsAndLandedTab.tsx`: 부대비용(운임/보험료/기타) 관리, 3대 배분방식(금액/수량/중량) 선택, 배분단가 입고 실행 버튼 (184줄)
- `src/components/trade/imports/ImportSettlementTab.tsx`: 결제 환율 입력, 외환차손익 실시간 계산, 회계 계정(251/103/952/907) 전표 발행 (176줄)
- `src/components/trade/imports/ImportDetailView.tsx`: 4대 탭(선적서류/통관/부대비용 및 입고원가/외화결제) 통합 컨테이너 뷰 (79줄)
- `src/components/trade/imports/importRender.test.ts`: 포맷터, 상태 뱃지, 목록 테이블, 상세 헤더 SSR 렌더링 단위 테스트 (101줄)

### page (`src/app/[lang]/orders/imports/**`)
- `src/app/[lang]/orders/imports/page.tsx`: `<SubscriptionGuard feature="trade">` 기반 수입관리 메인 페이지 (73줄)

---

## 2. Verify 실제 출력 및 exit code
```
$ npx vitest run src/components/trade/imports
 ✓ src/components/trade/imports/importRender.test.ts (4 tests)
Test Files  1 passed (1)
     Tests  4 passed (4)
exit code: 0

$ npx eslint --ext .ts,.tsx --max-warnings 0 "src/app/[lang]/orders/imports" src/components/trade/imports
exit code: 0 (0 warnings, 0 errors)

$ node scripts/harness/modal-portal-guard.mjs
[Modal Portal] PASS: 1178 files scanned, 0 unportaled modal elements (allowed baseline: 8 in 7 files)
exit code: 0

$ node scripts/harness/kst-guard.mjs
[kst-guard] 실측치: A(toLocale)=82, B(+9h)=2, C(JSX toISO)=1
[kst-guard] 기준선: A=82, B=2, C=1
[kst-guard] PASS: KST 래칫 기준선 검사를 통과했습니다.
exit code: 0
```

---

## 3. 메뉴 등록 명세 (인계용 — `src/data/erpModules/` 반영용)
지침에 따라 `src/data/erpModules/**`는 직접 수정하지 않았으며, 아래 명세대로 메뉴 및 라우트를 등록할 수 있습니다:

### `src/data/erpModules/operations.ts` 또는 `src/data/erpModules/categories.ts` (무역 scm-group-3 / trade 그룹):
```typescript
{
  key: 'trade-imports',
  href: '/orders/imports',
  label: t('수입관리'),
  icon: Ship, // 또는 ArrowDownToLine
  feature: 'trade',
  permissionKey: 'canViewSales', // 또는 canManageWarehouse
}
```

### `MENU_ITEM_FEATURE` 매핑:
```typescript
'scm.trade-imports': 'trade',
```

---

## 4. 신규 한국어 키 목록 (`src/locales/ko.json` 등록용)
지침에 따라 `src/locales/ko.json`을 직접 수정하지 않았으며, 신규 생성된 UI 컴포넌트에서 사용한 정적 한국어 키 목록은 다음과 같습니다:

```json
{
  "수입관리": "수입관리",
  "신규 수입 등록": "신규 수입 등록",
  "수입 건 등록": "수입 건 등록",
  "수입 통관": "수입 통관",
  "수입 통관 신고 및 세액 관리": "수입 통관 신고 및 세액 관리",
  "수입신고번호": "수입신고번호",
  "발주 및 선적 서류": "발주 및 선적 서류",
  "선적완료": "선적완료",
  "도착완료": "도착완료",
  "통관완료": "통관완료",
  "입고완료": "입고완료",
  "정산마감": "정산마감",
  "선적 서류 및 B/L 정보": "선적 서류 및 B/L 정보",
  "선사 / 운송사": "선사 / 운송사",
  "출항일자": "출항일자",
  "도착예정일 (ETA)": "도착예정일 (ETA)",
  "도착일자": "도착일자",
  "무역서류 인식 서비스 열기 ↗": "무역서류 인식 서비스 열기 ↗",
  "선적 완료 처리": "선적 완료 처리",
  "입항 / 도착 완료 처리": "입항 / 도착 완료 처리",
  "관세청 UNI-PASS 조회": "관세청 UNI-PASS 조회",
  "관세청 실시간 화물 통관 상태": "관세청 실시간 화물 통관 상태",
  "처리단계": "처리단계",
  "통관일자": "통관일자",
  "관세 (원)": "관세 (원)",
  "부가세 (원) — 매입세액": "부가세 (원) — 매입세액",
  "통관 수수료 (원)": "통관 수수료 (원)",
  "HS 코드": "HS 코드",
  "입고원가 가산 합계 (관세 + 통관수수료)": "입고원가 가산 합계 (관세 + 통관수수료)",
  "부가세 (매입세액 공제 대상 - 재고원가 제외)": "부가세 (매입세액 공제 대상 - 재고원가 제외)",
  "통관 신고 및 세액 확정 (CLEARED)": "통관 신고 및 세액 확정 (CLEARED)",
  "부대비용 및 입고원가": "부대비용 및 입고원가",
  "부대비용 설정 및 배분 기준": "부대비용 설정 및 배분 기준",
  "운임·보험료 등 부대비용을 품목별 금액, 수량 또는 중량 비례로 배분합니다.": "운임·보험료 등 부대비용을 품목별 금액, 수량 또는 중량 비례로 배분합니다.",
  "+ 비용 항목 추가": "+ 비용 항목 추가",
  "운임 (FREIGHT)": "운임 (FREIGHT)",
  "보험료 (INSURANCE)": "보험료 (INSURANCE)",
  "기타 부대비용 (OTHER)": "기타 부대비용 (OTHER)",
  "배분 방식": "배분 방식",
  "금액 비례 (기본)": "금액 비례 (기본)",
  "수량 비례": "수량 비례",
  "중량 비례": "중량 비례",
  "부대비용 저장 및 배분 갱신": "부대비용 저장 및 배분 갱신",
  "입고 원가 미리보기": "입고 원가 미리보기",
  "입고 단가": "입고 단가",
  "배분 단가로 입고 (이동평균 반영)": "배분 단가로 입고 (이동평균 반영)",
  "해외 매입채무 외화 결제 및 외환차손익": "해외 매입채무 외화 결제 및 외환차손익",
  "발주 시점의 환율과 실제 지급 시점의 환율 차이에 따른 실현 외환차손익을 자동 계상합니다.": "발주 시점의 환율과 실제 지급 시점의 환율 차이에 따른 실현 외환차손익을 자동 계상합니다.",
  "외화 결제 대상액": "외화 결제 대상액",
  "발주 기준 환율": "발주 기준 환율",
  "발주 시점 장부금액": "발주 시점 장부금액",
  "실제 결제 환율 (원)": "실제 결제 환율 (원)",
  "결제 일자": "결제 일자",
  "출금 계좌": "출금 계좌",
  "103 보통예금": "103 보통예금",
  "104 외화예금": "104 외화예금",
  "외환차손익 전표 미리보기": "외환차손익 전표 미리보기",
  "외환차손 (손실)": "외환차손 (손실)",
  "외환차익 (이익)": "외환차익 (이익)",
  "실제 결제 원화액": "실제 결제 원화액",
  "차손익 금액": "차손익 금액",
  "외상매입금 (251)": "외상매입금 (251)",
  "회계 계정과목": "회계 계정과목",
  "외화 결제 및 회계 전표 발행 (CLOSED)": "외화 결제 및 회계 전표 발행 (CLOSED)"
}
```
