# SPEC — 신용장(L/C) 등록·수정·목록 (T-7c)

## 1. 화면

| 경로 | 파일 | 내용 |
|---|---|---|
| `/orders/trade-docs/lc` | `app/[lang]/orders/trade-docs/lc/page.tsx` | 신용장 목록(검색) + [신용장 등록] + 행별 [수정]·[삭제] |
| 등록/수정 창 | `components/trade/LcForm.tsx` (ModalPortal) | 16칸 입력. 수정 때 신용장 번호는 잠금 |
| `/orders/trade-docs` | 기존 목록 화면 | 오른쪽 위에 [신용장 관리] 링크 추가(보기 권한·열림일 때만) |

- 목록 열: 번호 · 개설 의뢰인 · 수익자 · 선적항 · 선적 기한 · 유효 기한 · 금액(`1,234.5 USD`, 통화 코드 뒤 붙임, '₩' 금지) · 분할 선적.
- 검색: 번호·의뢰인·수익자·개설 은행 부분 일치(화면 안에서만).
- 상태: 불러오는 중 / 오류(`tradeErrorText`) / 비어 있음 / 닫힘(`NOT_OPEN` 또는 보기 권한 없음 → "무역 서류 인식은 준비 중입니다.").

## 2. 입력 칸과 검사 (화면 Zod `components/trade/lcForm.logic.ts` = 서버 `lib/trade/lcInput.ts`)

| 칸 | 필수 | 규칙 |
|---|---|---|
| lc_number | ● | 앞뒤 공백 제거·대문자, `^[A-Z0-9][A-Z0-9/._-]{0,34}$`, 수정 불가 |
| issuing_bank · applicant · beneficiary | ● | 1~100자, 제어문자·`< >` 금지 |
| port_of_loading · port_of_discharge | ● | 위와 같음. 항구 이름 해석은 서버(`normalizePort`)가 하고 못 알아보면 `INVALID_LC{field}` |
| latest_shipment_date · expiry_date | ● | `YYYY-MM-DD` 실제 날짜, 선적 기한 ≤ 유효 기한 |
| amount | ● | 쉼표 제거 후 `^(0|[1-9]\d{0,14})(\.\d{1,2})?$`, 0 초과. 문자열로 보냄 |
| currency | ● | 영문 3자, 대문자로 |
| presentation_days | | 정수 1~60, 비우면 21 |
| tolerance_pct | | 0~10, 소수 둘째 자리, 비우면 0 |
| max_weight_kg | | 비우면 null, 0 초과 ~ 1e9 |
| partial_shipment | | 정하지 않음(null) / ALLOWED / PROHIBITED |
| bank_holidays | | 쉼표·줄바꿈 구분 날짜, 60개까지, 중복 제거·정렬 |
| memo | | 500자까지, 제어문자·`< >` 금지 |

- 화면 검사에 걸린 칸은 빨간 테두리 + 안내 문구. 서버가 `INVALID_LC` 와 `field` 를 돌려주면 같은 칸을 표시한다.

## 3. API (T-5b 기존, 이번에 바꾸지 않음)

| 메서드 | 경로 | 권한 | 비고 |
|---|---|---|---|
| GET | `/api/trade/letters-of-credit` | 보기(v) | 보관 제외, 선적 기한 순, 200건 |
| POST | `/api/trade/letters-of-credit` | 영업 쓰기(sw) | `Idempotency-Key` 필수. 화면은 같은 입력이면 같은 키, 입력이 바뀌면 새 키. 201 새로 / 200 재생 |
| PATCH | `/api/trade/letters-of-credit/{id}` | sw | `{ rev, ...바뀐 칸만 }`. lc_number 금지. rev 다르면 409 `REV_CONFLICT` |
| DELETE | `/api/trade/letters-of-credit/{id}` | sw | 참조 서류 있으면 보관(`archived:true`), 없으면 삭제(`deleted:true`) |

- 모두 `authorizeTrade`(= `verifyUser`) → `resolveLcActor`(권한·`isTradeOpen` 플래그·지점 범위) → firebase-admin 트랜잭션. 오류는 `tradeErrorResponse` 코드로만 받고 화면 문구는 코드로 고른다(서버 원문 노출 없음).

## 4. 권한·플래그

- 화면 권한 계산은 목록과 같은 `deriveAccess`: 쓰기 버튼은 `access.sw`, 목록은 `access.v`.
- 플래그는 서버가 판정(`lib/trade/tradeAccess.ts isTradeOpen`) → `NOT_OPEN` 이면 화면은 닫힘 상태.

## 5. 메뉴·라우트

- `data/erpModules/operations.ts` scm-group-3 에 `trade-docs`(`/orders/trade-docs`), `trade-lc`(`/orders/trade-docs/lc`) 를 기존 `trade` 앞에 추가.
- `data/erpModules/categories.ts` 영업·구매 › 무역 그룹: `trade-docs`, `trade-lc`, `trade` 순(활성 표시가 `/scm?tab=trade` 보다 먼저 맞도록).
- `lib/subscription/featureAccess.ts` `MENU_ITEM_FEATURE` 에 두 항목을 `trade` 기능으로 → 영업 또는 SCM 구독이면 열림.
- 끄기 스위치: `SystemSettings` 메뉴 `scm_trade-docs` / `scm_trade-lc` = false 면 메뉴 숨김 + `ModuleAccessGuard` 차단.
- 경로 표시줄: `components/topnav/topNavBreadcrumb.ts`.

## 6. Firestore

- 컬렉션: `lettersOfCreditCol(db, cc)` (T-5b). 규칙·인덱스 변경 없음 — 클라이언트는 직접 읽지 않고 API 만 쓴다.
