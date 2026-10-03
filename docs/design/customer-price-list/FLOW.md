# FLOW — 거래처별 단가표

> C4 Level 3 (Component) — 단가표 화면·API·수주 연동 흐름. 화면 번호(P1~P5)는 WIREFRAME.md와 맞춘다. 서버 규칙은 SPEC §2~§5.

## 1. 사용자 경로

```
영업 > 거래처별 단가표 (메뉴 data/erpModules/business.ts:30 의 disabled 해제, href /sales?tab=pricing)
 └ P1 거래처 선택 → 그 거래처의 단가 표 (GET /api/sales/price-list?client_id=)
    ├ [단가 추가] (변경 권한자만) → P2 모달 → POST /api/sales/price-list
    │   ├ 400 INVALID_PRICE / INVALID_PERIOD → 입력칸 오류 표시
    │   ├ 409 PRICE_PERIOD_OVERLAP → "이미 N월 ~ M월 단가가 있습니다" + 겹친 기간 표시, 모달 유지
    │   ├ 409 PRICE_REV_CONFLICT → "다른 사람이 먼저 바꿨습니다" → 최신 값으로 새로고침 후 다시 확인
    │   └ 201/200 → 표 갱신, 새 기간이 열린 기간을 닫았으면(AUTO_CLOSE) 안내 한 줄
    ├ 행 [수정] [종료] [삭제(시작 전만)] [이력] → P4 이력 패널 (GET …/{priceId}/history)
    ├ [엑셀로 올리기] → P3: 파일 선택 → 미리보기(preview) → 확인 → 확정(commit) → 결과 요약
    └ [엑셀로 내려받기] → 현재 거래처(또는 전체) 단가를 .xlsx 로 (safeCell 적용)

영업 > 수주 등록 (공용 품목 선택기, S1)
 └ 거래처 선택 → 줄 추가마다 POST /api/sales/price-list/resolve → 단가 자동 채움 + 배지 "단가표" / "기준가"
    ├ 사용자가 단가를 바꾸면 줄에 "수동 변경 — 승인 필요(대표는 즉시)" 안내 (서버 규칙과 같은 표시)
    └ [수주 저장] → POST /api/trade/sales-orders (서버가 단가를 다시 정한다, §2)

영업 > 발주 결재함 (OrderApprovalsTab.tsx:77-86, 124-128)
 └ PENDING_PRICE_APPROVAL 줄: "단가표/기준 1,200 → 요청 1,000 (−16.7%)" 표시, 승인·반려(/api/trade/pipeline)
견적 작성(quotations/page.tsx:86-105)
 └ 거래처 선택 후 품목을 고르면 단가표 단가를 채움 (현재의 PriceContracts 재사용 제거, 구매 계약과 분리)
```

## 2. 서버 흐름 — 수주 생성 (SalesService.createOrder 확장)

```
인증(verifyUser, 모듈 게이트 /api/sales·/api/trade) → 입력 검증(zod, price 정수·quantity 양의 정수)
 → runTransaction
    [읽기 전부] 멱등 로그 → Clients/{client_id} → (한도>0이면) clientReceivables
                → ClientPrices getAll(줄별 priceId, 중복 제거)           ← 새로 추가
    [계산] 줄마다 master 가격·item_key → 유효 기간(KST 오늘) → 기준단가 = 단가표 ?? 마스터
           요청 단가 없음/기준과 같음/마스터와 같음 → 기준단가 (승인 불필요)
           그 밖 → 수동 변경: master/admin 즉시, 그 외 PENDING_PRICE_APPROVAL
           줄 공급가=floor(단가×수량), VAT=floor(공급가×0.1), 합계 서버 계산
    [신용 한도 검사] → 채번(generateDocNumber) → 수주 set(줄에 price_source·list_price·price_list_version) → 멱등 로그 set
```
- 단가표를 못 읽는 오류(권한·네트워크)는 **조용히 마스터가로 대체하지 않는다**: 트랜잭션이 실패하고 수주가 만들어지지 않는다(잘못된 단가로 수주가 나가는 것보다 낫다).
- 단가표 문서가 없거나 유효 기간이 없으면 종전 경로와 완전히 같다(회귀 없음).

## 3. 서버 흐름 — 단가 등록·수정 (POST /api/sales/price-list)

```
인증 → 권한 W(master/admin 또는 canWriteSales ∧ canApproveOrders) → 입력 검증(400, 쓰기 0)
 → client 존재 확인(Clients/{id}, 없으면 404) → 품목 키 확정(마스터는 listCompanyItems 에서 확인, 자체코드는 형식 검증)
 → runTransaction
    [읽기] ClientPrices/{priceId}
    ├ expected_rev ≠ 문서 rev(없으면 0) → 409 PRICE_REV_CONFLICT (쓰기 0)
    ├ applyPeriod 겹침 → 409 PRICE_PERIOD_OVERLAP (쓰기 0)
    ├ 같은 기간·같은 단가 → 변경 없음, rev 유지, 200
    └ [쓰기] periods 갱신(+필요 시 이전 열린 기간 닫기) · rev+1 · ClientPriceChanges 추가
 → 200/201 {priceId, rev}
```

## 4. 서버 흐름 — 엑셀 가져오기

```
인증 → 권한 W → 파일 검증(확장자·크기·매직바이트·시트 수) → 파싱 → 행 수 > 2,000 이면 400
 → 거래처 목록·마스터 품목을 1회씩 읽어 메모리 인덱스 → 행 검증(거래처·품목·단가·날짜) 및 파일 내 중복·겹침
 ├ mode=preview → 행별 new/update/unchanged/error + 자체 품목 경고 (쓰기 0)
 └ mode=commit  → (거래처,품목) 묶음마다 §3 의 트랜잭션 → 행 단위 부분 성공
               → {applied, unchanged, failed:[{row, code, message}]}  (재실행해도 unchanged 로 안전)
```

## 5. 예외 상황 정리

- **두 사람이 같은 단가를 동시에 수정**: 둘 다 같은 `rev`를 들고 있으므로 먼저 쓴 쪽만 성공, 나머지는 409. 로그는 1건.
- **수주 입력 중 단가표가 바뀜**: 화면 단가가 기준과 달라져 "수동 변경"으로 판정 → 승인 대기. 화면은 수주 저장 직전에 resolve를 한 번 더 호출해 달라지면 확인을 요구한다.
- **단가 종료일이 지난 뒤 수주**: 마스터가로 돌아간다(종료는 "그 가격 끝"이지 "0원"이 아니다). 만료 임박은 화면 배지로만 알린다.
- **거래처 삭제**: `Clients` 삭제는 단가 문서를 지우지 않는다(`app/api/scm/clients/[id]/route.ts:78-79`). 남은 문서는 해당 거래처를 고를 수 없어 무해하다 → 다음 확인.
- **같은 SKU가 여러 창고**: 키는 SKU(없으면 문서 id)라 창고가 달라도 같은 단가표 행이다.
- **영업 단독 구독사(품목 마스터 없음)**: 단가표의 자체 품목코드(F 키)로 등록, 수주 줄은 `price_key`로 조회. 마스터가 있는 회사는 선택기가 M 키를 자동으로 만든다.
- **견적→수주 전환**: 견적 줄 단가가 그대로 수주에 들어간다. 단가표는 견적 작성 때만 개입(범위 §4).
- **미수금·출하·전표**: 수주 줄 단가(스냅샷)를 따르므로 단가표 변경이 이미 만든 수주·출하·원장에 영향을 주지 않는다.
- **권한 없는 사용자가 단가표 화면 직접 접근**: 조회는 `canViewSales`, 버튼은 숨기되 서버가 최종 판정(403).
