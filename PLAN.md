# 판매주문(SalesOrders) 승인 기능 — 기존 결재 화면에 추가

## Context
`src/app/api/trade/pipeline/route.ts`의 `APPROVE_SALES` 액션(`ScmPipelineService.approveSalesOrder`)은 잘 만들어진 백엔드입니다 — `SalesOrders` 문서 승인 시 재고를 확인해서 부족하면 자동으로 `PurchaseOrders`(발주서)를 생성하고 상태를 `WAITING_PURCHASE`로, 충분하면 재고를 차감하고 `WAITING_SHIPMENT`로 전환합니다. 그런데 이걸 호출하는 화면이 어디에도 없습니다.

지금 실사용 중인 `OrderApprovalsTab.tsx`(`SalesApprovalsFrame.tsx`가 감싸는 컴포넌트)는 `Orders` 컬렉션(발주 요청)을 승인하는 **다른 기능**이고, 그대로 유지합니다 — 여기에 `SalesOrders`(판매주문) 승인 섹션을 하나 더 추가합니다.

추가로, `trade/pipeline/route.ts`는 오늘 발견한 것과 같은 클래스의 버그가 있습니다: `decodedToken.companyCode`, `decodedToken.role`을 Firebase ID 토큰의 커스텀 클레임에서 직접 읽는데, 이 클레임들은 실제로 어디에서도 설정된 적이 없습니다(`set-claims/route.ts`는 `branch`/`rankWeight`만 설정). 그래서 이 라우트는 지금 호출해도 항상 403이 나서 원래도 못 썼을 겁니다.

## 목표

### 1. `trade/pipeline/route.ts` 인증 수정
`verifyFirebaseIdToken` + `decodedToken.companyCode`/`decodedToken.role` 직접 신뢰 방식을 제거하고, `src/lib/api-auth.ts`의 `verifyUser(request)`로 교체하세요(오늘 다른 12개 라우트에 적용한 것과 동일한 패턴). `company_code`는 `authResult.userData.company_code`, role 체크는 `authResult.userData.role`로 하세요.

### 2. 반려(REJECT_SALES) 액션 추가
`ScmPipelineService`에 `rejectSalesOrder(companyCode, orderId, uid, reason?)` 메서드를 추가하세요 — `approveSalesOrder`와 비슷한 구조(트랜잭션, 멱등성 체크)로 만들되, 재고 로직 없이 단순히 `SalesOrders/{orderId}`의 `status`를 `'CANCELLED'`로 변경하고 반려 사유를 기록하며, 반려 알림(`NotificationTriggerService`)을 보내세요.
`trade/pipeline/route.ts`의 zod 스키마(`PipelineActionSchema`)에 `'REJECT_SALES'`를 액션 enum에 추가하고, 핸들러에 분기를 추가하세요.

### 3. `OrderApprovalsTab.tsx`에 "판매주문 승인" 섹션 추가
기존 "결재 대기 발주 요청" / "최근 결재 완료 내역" 두 섹션과 같은 화면(같은 컴포넌트 파일) 안에, **세 번째 섹션 "판매주문 승인 대기"**를 추가하세요.
- 데이터는 `src/hooks/useSalesOrders.ts`(이미 `SalesOrders` 컬렉션을 실시간 구독 중)의 `salesOrders` 중 `status === 'PENDING'`인 것들을 사용하세요. 이 훅을 `OrderApprovalsTab`에서 직접 호출하거나, 상위 컴포넌트(`SalesApprovalsFrame.tsx` 또는 그 부모)에서 이미 호출 중이면 props로 내려주세요 — 코드베이스 구조를 먼저 확인해서 중복 구독이 생기지 않게 하세요.
- 각 행에 주문번호/거래처/금액 등 기존 발주요청 섹션과 비슷한 정보 표시, `canApproveOrders` 권한이 있는 사람에게만 승인/반려 버튼 노출(기존 발주요청 섹션과 동일한 권한 조건 재사용).
- 승인 버튼: `POST /api/trade/pipeline` `{ action: 'APPROVE_SALES', orderId }` 호출. 성공 시 결과의 `status`(`WAITING_PURCHASE` 또는 `WAITING_SHIPMENT`)에 따라 다른 안내 토스트를 보여주세요(예: "재고 부족으로 발주서가 자동 생성되었습니다" vs "출하 대기 상태로 전환되었습니다").
- 반려 버튼: `POST /api/trade/pipeline` `{ action: 'REJECT_SALES', orderId }` 호출.
- 두 버튼 다 `useApiClient()`(`apiFetch`)를 써서 Bearer 토큰이 자동으로 붙게 하세요(기존 `handleApprove` 함수와 동일한 패턴).

## 하지 말 것
- `OrderApprovalsTab`의 기존 "발주 요청"(`Orders` 컬렉션) 섹션과 `/api/sales/orders/approve` 라우트는 건드리지 마세요 — 완전히 다른 기능이라 그대로 둡니다.
- 오늘 다른 배치는 건드리지 마세요.
- `--no-verify` 쓰지 마세요. 커밋하지 마세요.

## 검증
1. `npx tsc --noEmit`, `npx eslint --max-warnings=0`.
2. `npm run build` 통과.
3. `trade/pipeline`이 이제 `verifyUser()`로 인증하는지, 인증 없이 호출 시 401이 나는지 확인.
4. `REJECT_SALES` 액션이 정상적으로 상태를 CANCELLED로 바꾸는지 코드로 확인.
5. `OrderApprovalsTab.tsx`의 새 섹션이 실제 `SalesOrders` PENDING 데이터를 보여주고, 승인/반려 버튼이 올바른 API를 호출하는지 확인.
6. 결과 보고.
