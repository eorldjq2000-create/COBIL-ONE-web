# REPORT_IMP-1: 수입관리·통관 서버(API·계산)

## 1. 수정 파일 목록 (owns 대조)
모든 변경 파일은 `owns` 계약 범위 내에 존재하며, 전 파일이 `<= 199` 줄 규격을 만족합니다.

### lib (`src/lib/trade/imports/**`)
- `src/lib/trade/imports/types.ts`: 수입 건, 품목, 통관, 부대비용, 배분결과, 외환차손익 데이터 모델 및 인터페이스 정의 (93줄)
- `src/lib/trade/imports/landedCost.ts`: `allocateLandedCost` 순수 함수 (VALUE, QTY, WEIGHT 3방식 배분 및 1원 단위 합계 단수 보정) (165줄)
- `src/lib/trade/imports/landedCost.test.ts`: 배분 3방식, 단수 보정, 부가세 제외 등 단위 테스트 6건 (110줄)
- `src/lib/trade/imports/fxSettlement.ts`: `fxSettlement` 순수 함수 (`calculateFxGainLoss` 매입채무 재사용) (39줄)
- `src/lib/trade/imports/fxSettlement.test.ts`: 환율 상승/하락/변동없음/JPY 외환차손익 단위 테스트 4건 (47줄)
- `src/lib/trade/imports/statusTransition.ts`: 상태 전이 머신 (`ORDERED` -> `SHIPPED` -> `ARRIVED` -> `CLEARED` -> `RECEIVED` -> `CLOSED`) (52줄)
- `src/lib/trade/imports/statusTransition.test.ts`: 상태 전이 허용 및 역방향/건너뛰기 거부 단위 테스트 3건 (33줄)
- `src/lib/trade/imports/importSchemas.ts`: 생성, 상세수정, 통관신고, 부대비용, 입고, 결제 Zod 스키마 검증기 (70줄)

### services (`src/services/trade/imports/**`)
- `src/services/trade/imports/index.ts`: 서비스 모듈 엔트리포인트 (6줄)
- `src/services/trade/imports/importShipmentCrud.ts`: 수입 건 생성, 단건 조회, 목록 조회, 선적정보 수정 (131줄)
- `src/services/trade/imports/importCustomsService.ts`: 통관 신고 등록, 상태 CLEARED 전이, 관세 배분 재계산 (47줄)
- `src/services/trade/imports/importCostsService.ts`: 부대비용 등록, 배분방식 변경, 입고단가 재계산 (49줄)
- `src/services/trade/imports/importReceiveService.ts`: 재고 트랜잭션, `applyStockChangeInTx` 연동 입고 및 이동평균단가 반영, 상태 RECEIVED 전이 (93줄)
- `src/services/trade/imports/importSettleService.ts`: 외화 결제 정산, `assertMonthOpen` 월 마감 검사, `fxSettlement` 연동 외환차손익 자동 전표 발행, 상태 CLOSED 전이 (143줄)
- `src/services/trade/imports/importServices.test.ts`: 수입 전체 라이프사이클(생성->통관->비용->입고->결제/마감월거부) 통합 테스트 5건 (101줄)

### api (`src/app/api/trade/imports/**`)
- `src/app/api/trade/imports/route.ts`: GET 목록 조회, POST 수입 건 등록 (79줄)
- `src/app/api/trade/imports/[id]/route.ts`: GET 단건 상세 조회, PATCH 선적·도착 정보 수정 (77줄)
- `src/app/api/trade/imports/[id]/customs/route.ts`: POST 통관 신고 등록 (51줄)
- `src/app/api/trade/imports/[id]/costs/route.ts`: POST 부대비용 등록 및 배분 (54줄)
- `src/app/api/trade/imports/[id]/receive/route.ts`: POST 배분 단가 기준 재고 입고 (50줄)
- `src/app/api/trade/imports/[id]/settle/route.ts`: POST 외화 결제 및 회계 전표 발행 (64줄)
- `src/app/api/trade/imports/route.test.ts`: 6개 API 엔드포인트 종합 라우트 테스트 8건 (174줄)

---

## 2. Verify 실제 출력 및 exit code
```
$ npx vitest run src/lib/trade/imports src/services/trade/imports src/app/api/trade/imports
 ✓ src/lib/trade/imports/landedCost.test.ts (6 tests)
 ✓ src/lib/trade/imports/statusTransition.test.ts (3 tests)
 ✓ src/lib/trade/imports/fxSettlement.test.ts (4 tests)
 ✓ src/services/trade/imports/importServices.test.ts (5 tests)
 ✓ src/app/api/trade/imports/route.test.ts (8 tests)
Test Files  5 passed (5)
     Tests  26 passed (26)
exit code: 0

$ npx eslint --ext .ts,.tsx --max-warnings 0 src/lib/trade/imports src/services/trade/imports src/app/api/trade/imports
exit code: 0 (0 warnings, 0 errors)

$ node scripts/harness/error-leak-guard.mjs
[Error Leak Guard] 에러 원문 노출 매치 건수: 94 (기준선: 94)
[Error Leak Guard] PASS: 에러 원문 노출 래칫 기준선 검사를 통과했습니다.
exit code: 0

$ node scripts/harness/kst-guard.mjs
[kst-guard] 실측치: A(toLocale)=82, B(+9h)=2, C(JSX toISO)=1
[kst-guard] 기준선: A=82, B=2, C=1
[kst-guard] PASS: KST 래칫 기준선 검사를 통과했습니다.
exit code: 0
```

---

## 3. 못 한 항목
- 없음 (계약 명세 100% 충족).

---

## 4. 범위 밖이라 안 고친 발견 사항
- `src/locales/ko.json` 및 `src/data/erpModules/**`는 지침에 따라 직접 수정하지 않고, 부모 에이전트/사용자가 반영할 수 있도록 최종 보고서에 메뉴 등록 명세 및 신규 i18n 한국어 키 목록을 정리하여 인계함.
