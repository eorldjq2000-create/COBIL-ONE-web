# REPORT_ADDON-2

## 1. 구현 요약
- **연동 부가 옵션 구독 카드 (`src/components/billing/AddonSubscriptionCard.tsx`)**:
  - 홈택스 자동수집(월 40,000원) 및 은행 계좌 자동수집(월 7,000원/계좌) 선택 UI 카드 구현.
  - 은행 옵션 선택 시 연동 계좌 수량(`qty`, 최소 1 ~ 최대 50) 증감 버튼 및 실시간 요금 반영.
  - 회계(`finance`) 모듈 미구독 시 카드 비활성화 및 "회계 모듈 구독 필요" 안내 배지 표시.
- **연동 미구독 안내 배너 (`src/components/billing/AddonRequiredNotice.tsx`)**:
  - 은행/부가세 화면에서 연동 옵션 미구독 시 노출할 수 있는 재사용 가능 배너.
  - 자동수집 유료 옵션 구독 유도 및 수동 엑셀 업로드 유도 메시지, 구독 페이지 이동 링크/콜백 제공.
- **빌링 페이지 탭 연동 (`src/app/[lang]/settings/billing/`)**:
  - `SubscriptionModuleTab.tsx`: 기본 모듈 그리드 하단에 `AddonSubscriptionCard` 컴포넌트 배치.
  - `useBillingPricing.ts`: `toggleModule(id, qty)` 형태로 수량 인자를 지원하도록 확장.

## 2. 신규 다국어 번역 키 목록 (`src/locales/ko.json` 등록 필요)
오케스트레이터가 `ko.json`에 일괄 병합할 수 있도록 신규 `t('...')` 키를 명시합니다:
```json
{
  "자동수집은 연동 옵션에서 켤 수 있습니다 — 지금은 엑셀 업로드": "자동수집은 연동 옵션에서 켤 수 있습니다 — 지금은 엑셀 업로드",
  "홈택스 스크래핑": "홈택스 스크래핑",
  "통장 스크래핑": "통장 스크래핑",
  "홈택스 자동수집 옵션을 구독하시면 매입·매출 세금계산서와 현금영수증이 자동으로 동기화됩니다.": "홈택스 자동수집 옵션을 구독하시면 매입·매출 세금계산서와 현금영수증이 자동으로 동기화됩니다.",
  "은행 계좌 자동수집 옵션을 구독하시면 등록된 계좌의 입출금 거래내역이 자동으로 동기화됩니다.": "은행 계좌 자동수집 옵션을 구독하시면 등록된 계좌의 입출금 거래내역이 자동으로 동기화됩니다.",
  "연동 옵션 구독하기": "연동 옵션 구독하기",
  "연동 부가 옵션 (유료)": "연동 부가 옵션 (유료)",
  "국세청 홈택스 및 은행 계좌 자동 수집을 위한 공식 정액제 옵션입니다.": "국세청 홈택스 및 은행 계좌 자동 수집을 위한 공식 정액제 옵션입니다.",
  "회계 모듈 구독 필요": "회계 모듈 구독 필요",
  "홈택스 자동수집": "홈택스 자동수집",
  "/월 (회사당)": "/월 (회사당)",
  "홈택스 전자세금계산서·현금영수증 자동수집 (회사당 월 정액)": "홈택스 전자세금계산서·현금영수증 자동수집 (회사당 월 정액)",
  "은행 계좌 자동수집": "은행 계좌 자동수집",
  "/월": "/월",
  "은행 계좌 거래내역 자동수집 (계좌당 월 7,000원)": "은행 계좌 거래내역 자동수집 (계좌당 월 7,000원)",
  "연동 대상 계좌 수": "연동 대상 계좌 수",
  "개 계좌": "개 계좌"
}
```

## 3. 변경 파일 목록 (owns 준수)
- `src/components/billing/AddonSubscriptionCard.tsx` (180 lines)
- `src/components/billing/AddonSubscriptionCard.test.ts` (39 lines)
- `src/components/billing/AddonRequiredNotice.tsx` (79 lines)
- `src/components/billing/AddonRequiredNotice.test.ts` (40 lines)
- `src/app/[lang]/settings/billing/components/tabs/SubscriptionModuleTab.tsx` (137 lines)
- `src/app/[lang]/settings/billing/components/useBillingPricing.ts` (73 lines)

## 4. 검증 결과
- 컴포넌트 단위 테스트: **PASS (100%)**
- ESLint: **PASS (0 warnings)**
- `line-guard.mjs`: **PASS (모든 파일 <= 180 lines)**
- `kst-guard.mjs`: **PASS (Intl.NumberFormat 사용으로 toLocaleString 미발생)**
- Hardcoded JSX 점검: **PASS (581개 기준선 이하 유지)**
