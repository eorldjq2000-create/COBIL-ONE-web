# 물류 캐리어(DHL/FedEx) 국제배송 조회 — 수동모드 완성 + 회사별 API키로 자동전환

## Context
`src/app/api/logistics/carriers/route.ts`(DHL/FedEx/한국우편 조회 라우터)와 `src/lib/scm/carriers/{dhl,fedex,koreaPost,config}.ts`는 이미 어느 정도 만들어져 있지만 완전히 orphan입니다 — 이걸 호출하는 UI가 코드베이스 어디에도 없습니다. 게다가 인증도 없고, 전역 `process.env.DHL_API_KEY`/`FEDEX_API_KEY`만 참조합니다.

회사별 API키를 위한 암호화 인프라(`src/lib/scm/carriers/config.ts`의 `encryptCarrierKey`/`decryptCarrierKey`/`getTenantCarrierKey`, `Companies/{cc}/Settings/APIs.carrier_apis` 스키마)는 이미 설계되어 있는데, **`getTenantCarrierKey`가 서버 라우트에서 쓰라고 만든 함수인데 클라이언트 Firestore SDK(`@/lib/firebase`의 `db`)를 쓰고 있어서** 서버 API 라우트 컨텍스트에서 제대로 동작 안 합니다(인증 컨텍스트가 없어서 보안규칙에 막히거나 예기치 않게 실패). 그리고 `carriers/route.ts`는 이 함수를 아예 호출하지도 않습니다.

**사장님 결정**: 살려두고 지금은 수동으로 쓸 수 있게, 나중에 관리자가 API키 넣으면 자동 전환. 기존 국내택배 조회 기능(`ParcelTrackingModal.tsx`, `/api/external-apis/tracking`)과 똑같은 수동모드 패턴(관리자가 API 미설정 시 공식 조회 사이트 링크로 안내)을 따릅니다.

## 목표

### 1. `src/lib/scm/carriers/config.ts` — 서버 SDK로 수정
`getTenantCarrierKey`가 클라이언트 `db`(`@/lib/firebase`) 대신 서버 Admin SDK(`getAdminDb()`, `@/lib/firebase-admin`)를 쓰도록 고치세요. 함수 시그니처에 `adminDb: FirebaseFirestore.Firestore` 인자를 추가해서 호출부(2번)에서 주입받게 하세요(다른 서버 유틸 함수들과 동일한 패턴).

### 2. `src/app/api/logistics/carriers/route.ts` — 재작성
- **인증 추가**: `verifyUser(req)`로 인증하세요. `company_code`를 인증 결과에서 가져오세요.
- DHL/FedEx 조회 시, 전역 `process.env.DHL_API_KEY` 대신 `getTenantCarrierKey(company_code, 'dhl'|'fedex', adminDb)`로 **회사별로 암호화 저장된 키**를 우선 조회하세요. 회사별 키가 없으면(빈 문자열) 기존처럼 `trackDhlShipment`/`trackFedexShipment`가 키 없이 호출되어 각자 내부의 "시뮬레이션" 폴백을 타게 되는데, **이 폴백을 "시뮬레이션 가짜 데이터" 대신 수동모드 응답으로 바꾸세요**(아래 3번).

### 3. `src/lib/scm/carriers/dhl.ts`, `fedex.ts` — 시뮬레이션 대신 수동모드 신호로 변경
`apiKey`가 없을 때 지금처럼 가짜 "IN_TRANSIT (시뮬레이션)" 데이터를 리턴하지 말고, `carriers/route.ts`가 이 경우를 감지해서 (`/api/external-apis/tracking`의 `manualMode: true` 응답 패턴과 동일하게) 다음을 리턴하도록 하세요:
```json
{ "success": true, "manualMode": true, "message": "관리자가 DHL/FedEx API를 연결하면 여기서 바로 실시간 조회할 수 있습니다. 지금은 공식 조회 페이지에서 확인해 주세요." }
```
(`dhl.ts`/`fedex.ts` 함수 자체를 바꾸거나, `route.ts`에서 키가 없을 때 이 함수들을 아예 호출하지 않고 바로 manualMode 응답을 만들어도 됩니다 — 더 간단한 쪽으로 판단해서 구현하세요.)

### 4. `ParcelTrackingModal.tsx`에 DHL/FedEx 옵션 추가 (완전히 새 UI 만들지 말고 기존 것 확장)
기존 국내택배 5개(CJ/우체국/롯데/한진/로젠) 드롭다운에 `dhl`, `fedex` 옵션을 추가하세요.
- `OFFICIAL_TRACKING_URLS`에 두 항목 추가: `dhl: (inv) => \`https://www.dhl.com/kr-ko/home/tracking/tracking-express.html?submit=1&tracking-id=${inv}\``, `fedex: (inv) => \`https://www.fedex.com/fedextrack/?trknbr=${inv}\`` (실제 URL 포맷은 각 공식 사이트 조회 URL 규칙을 확인해서 정확하게 넣으세요).
- `handleTrack` 함수에서 `courier`가 `dhl`/`fedex`이면 `/api/external-apis/tracking` 대신 `/api/logistics/carriers?carrier=DHL&tracking_number=...`(또는 `FEDEX`)를 호출하도록 분기하세요. 이 새 라우트는 인증이 필요하니(2번에서 추가) `useApiClient()`(`apiFetch`)를 써서 Bearer 토큰이 붙게 하세요(이 모달이 지금 `fetch`를 직접 쓰고 있다면 `apiFetch`로 바꾸세요).
- 응답 형식이 국내택배(`ParcelTrackingData`, steps 배열)와 다르므로(`{ success, tracking: TrackingResult }`), DHL/FedEx 응답을 받으면 기존 `data`/`steps` UI 대신 간단한 상태 표시(캐리어/상태/위치/갱신시각)로 보여주거나, `TrackingResult`를 `ParcelTrackingData`와 비슷한 최소 형태로 매핑해서 기존 UI를 재사용하세요 — 판단해서 구현하되 국내택배 흐름은 절대 건드리지 마세요.
- `manualMode: true` 응답이면 기존 수동모드 UI(공식사이트 링크 버튼)를 그대로 재사용하세요 — 이미 있는 로직입니다.

## 하지 말 것
- 국내택배 5개(CJ/우체국/롯데/한진/로젠)와 `/api/external-apis/tracking` 라우트는 절대 건드리지 마세요 — 이미 완성된 기능입니다.
- 회사별 API키를 실제로 입력하는 관리자 화면은 이번 배치 범위 밖입니다(COBIL-admin-main 쪽 작업, 나중에 별도 진행). 이번엔 "키가 있으면 쓰고 없으면 수동모드"까지만 완성합니다.
- 오늘 다른 배치는 건드리지 마세요.
- `--no-verify` 쓰지 마세요. 커밋하지 마세요.

## 검증
1. `npx tsc --noEmit`, `npx eslint --max-warnings=0`.
2. `npm run build` 통과.
3. 인증 없이 `/api/logistics/carriers` 호출 시 401이 나는지 확인.
4. 회사별 API키가 없을 때 시뮬레이션 가짜 데이터 대신 `manualMode: true`가 리턴되는지 코드로 확인.
5. `ParcelTrackingModal.tsx`에서 DHL/FedEx 선택 시 올바른 라우트로 호출되고, 수동모드일 때 기존 공식사이트 링크 UI가 재사용되는지 확인.
6. 결과 보고.
