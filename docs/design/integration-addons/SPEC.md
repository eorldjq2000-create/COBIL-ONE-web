# 연동 부가 옵션 — SPEC

## 1. 카탈로그 추가 (`src/lib/subscription/moduleCatalog`)
| id | priceKey(요금표 필드) | 단위 | 수량 | 켜는 기능 |
|---|---|---|---|---|
| `addon_hometax` | `addon_hometax_monthly` | 회사/월 | 1 고정 | HTAX-1 홈택스 수집 |
| `addon_bank` | `addon_bank_monthly_per_account` | 계좌/월 | 1~N(선택) | BANK-1 은행 수집 |
- 기존 모듈과 구분 플래그 `kind:'ADDON'`(필수 모듈 아님, 다른 모듈 없이 단독 구매 불가 — 회계 모듈 구독 필요).
- 갱신 금액 계산(`calculateExpectedRenewalAmount`)·중도 일할(`computeMidTermCharge`)·활성화(`buildActiveModules`)에 수량(`qty`) 반영 — 기존 좌석(`moduleSeats`) 수량 처리 방식을 따른다.

## 2. 기능 게이트
- 서버 공통 `requireAddon(cc, 'addon_bank', {qty?})` → 없으면 403 `ADDON_REQUIRED`. BANK-1·HTAX-1 의 수집 API 첫 줄에서 호출(키 없음 409 보다 먼저 — 순서: 옵션 → 키 → 연결).
- 은행: 자동수집 대상으로 선택 가능한 계좌 수 ≤ `activeModules.addon_bank.qty`.

## 3. 팝빌 정액제 맞추기
- 옵션 결제 확정(기존 `applySubscriptionPayment` 이후 훅) → 팝빌 계좌 등록/홈택스 정액제 신청(TI 공급자 추상화에 `FlatRateProvider` 추가 — `registerBankAccount`, `closeBankAccount`, `getFlatRateState`). 실패 시 옵션은 유지하되 "연동 준비 중" + 관리자 알림(F4·F3).
- 해지·만료(기존 만료 크론) → 팝빌 해지 요청. 팝빌 해지는 다음 결제 주기부터 적용될 수 있으므로 우리 옵션 만료일과 차이를 관리자 화면(F1 고객사 360)에 표시.

## 4. 화면
- 고객: 설정 > 구독 > "연동 옵션" 카드 2개(설명·월 요금·계좌 수 선택·결제). 옵션 없음 상태의 은행·부가세 화면은 "자동수집은 연동 옵션에서 켤 수 있습니다 — 지금은 엑셀 업로드" + 옵션 링크.
- 관리자: 요금표 화면에 옵션 가격 2칸 + **원가 참고(팝빌 홈택스 30,000원/월·회사, 계좌조회 5,000원/월·계좌, 2026-11 확인)** 표시, 마진 % 계산 표시.

## 5. 시험
수량별 금액·일할, 갱신 금액 포함, 옵션 없음 403 순서(옵션→키→연결), 계좌 수 초과 선택 거부, 결제 확정 후에만 팝빌 등록(목), 해지 시 팝빌 해지 요청(목), 기존 모듈 요금 회귀(금액 변화 0).

## 공통
결제 규칙(common-payments): 서버 금액 재계산·포트원 실금액 대조·멱등. 화면 `t()`(ko.json 만), 파일 ≤199줄, 금액 `원`.

## 6. 확정 가격·조정 (사장님 2026-11-04)
| 항목 | 방식 | 기본값 | 관리자 조정 위치 |
|---|---|---|---|
| 홈택스 자동수집 | 유료 옵션(돈) | **회사당 월 40,000원** (원가 30,000원) | 요금표 `SystemConfig/Pricing.addon_hometax_monthly` |
| 은행 자동수집 | 유료 옵션(돈) | **계좌당 월 7,000원** (원가 5,000원) | `…addon_bank_monthly_per_account` |
| 세금계산서 발행 | **토큰 차감** | **1건 200토큰** | `…tax_invoice_tokens_per_issue` |
- 모든 값은 관리자 요금표 화면(`apps/admin` AdminPricingSection — ADM-F0 이후 위치)에서 숫자로 조정. 코드 상수는 위 기본값(폴백)만.
- 세금계산서 토큰 기본값 근거: 토큰 정가 1.5원(`SystemConfig/Pricing.pricePerToken`, `src/app/api/portone/prepare-token-purchase/tokenPricing.ts`), 최대 묶음 할인 30% → 실효 1.05원/토큰. 200토큰 = 정가 300원 / 최대 할인 210원 ≥ 원가 200원(팝빌 Best 요금, 2026-11 확인).
- 관리자 화면 표시: 입력한 토큰 수 × 정가 / × 최대 할인 단가 = 원화, **원가(200원) 미만이면 빨간 경고**(저장은 허용 — 판촉 판단은 사장님).

## 7. 세금계산서 토큰 차감 규칙 (TI-TOKEN-1)
- **발행 성공(팝빌 접수 확정) 시에만 차감** — `src/services/tokens/tokenLedger.ts` `consumeTokens`(사유 `TAX_INVOICE_ISSUE`, 멱등 키 = 세금계산서 문서 id + 발행 차수). 발행 실패·키 없음(수동 대기)은 차감 0.
- 발행 전 잔액 확인(`tokenPrecheck.getBalanceForPrecheck`) → 부족하면 409 `INSUFFICIENT_TOKENS` + "토큰 충전 또는 발행 대장에 수동 기록" 안내(가짜 발행 금지).
- 수정 발행도 1건으로 차감(팝빌도 1건 과금). 발행 취소는 환원 없음(팝빌 원가 이미 발생) — 화면에 미리 안내.
- 화면: 발행 버튼 옆 "1건 200토큰(현재 설정값)" 표시.
