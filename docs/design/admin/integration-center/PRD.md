# F0 연동 키·스위치 통합 화면 — PRD (관리자 전용)

## 왜
사장님 결정 D1: 외부 키는 **나중에 관리자 화면에서 입력**하면 고객앱이 바로 동작해야 한다. 그런데 지금은 일부를 입력할 화면이 없다(클로드 확인 2026-11-03):
- 팝빌 API 4개(`/api/admin/popbill/{credentials,status,webhook-enabled,webhook-token/rotate}`) — 화면 호출 0건
- 무역서류 `isTradeDocReady`(전역)·`tradeDocPilot`(회사) — 관리자 코드 0건(고객앱 `src/lib/trade/tradeAccess.ts:57,66` 이 읽음)
- DeepL·기상청 키, `auto_ai_report_enabled` — 0건
- 설정 저장 위치가 6가지 컬렉션 이름으로 흩어짐(`SystemConfig`·`system_config`·`System_Config`·`SystemSettings`·`Settings`·`config`)

## 범위
한 화면(`/system-api` 재구성)에서 **고객앱이 읽는 모든 외부 연동 키·스위치**를 섹션별로 보고·입력·켜고 끈다. 회사별 값은 회사 상세의 "연동" 탭.

## 범위 밖
설정 컬렉션 이름 통일(데이터 이전 필요 — 별도 결정), 연결 테스트(F3).

## 성공 기준
- 고객앱 grep 으로 찾은 키·스위치 **100%** 가 이 화면 표에 있다(SPEC §1 표 = 시험 고정값).
- 비밀값은 화면·응답·로그 어디에도 원문 없음(마지막 4자리).
- 저장 즉시 고객앱 반영(캐시 TTL 이 있으면 화면에 "최대 N분 뒤 반영" 표기).
